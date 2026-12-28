import type { AnswerSource, User } from "@contract";
import { config } from "../config";
import type { Db } from "../db";
import { embed } from "./model";

export interface Passage {
  id: string;
  file_id: string;
  file_name: string;
  sha256: string;
  page: number;
  sheet: string | null;
  row_no: number | null;
  section: string | null;
  text: string;
}

/**
 * A passage at least this similar is about what was asked. Chosen from 22 trial questions on
 * the demo library: on-topic ones scored 0.64 or more, and most off-topic ones 0.62 or less.
 */
export const RELEVANT = 0.63;
// How far behind a public passage an organisation's own passage may be and still come first.
const OWN_MARGIN = 0.08;

const columns = `p.id, p.file_id, f.file_name, f.sha256, p.page, p.sheet, p.row_no, p.section, p.text`;

/** Customer and access group are filtered before anything is searched. $1 and $2 are reserved. */
const visible = `FROM passages p JOIN source_files f ON f.id = p.file_id
  WHERE f.status = 'ready' AND p.customer_id IN ($1, 'shared') AND f.access_group = ANY($2)`;

/** A passage that defines a term usually spells it out, so search for the words too. */
const TERMS: [RegExp, string][] = [
  [/\bESG\b/i, "environmental social governance"],
  [/\bBRSR\b/i, "business responsibility sustainability report"],
  [/\bGHG\b/i, "greenhouse gas"],
  [/\bGRI\b/i, "global reporting initiative"],
];

// In an organisation's own files a short line with no punctuation is a title: it matches a
// question closely and answers nothing. The public library keeps its headings, because some of
// them are where an abbreviation is spelled out.
const NOT_A_TITLE = "(p.customer_id = 'shared' OR length(p.text) >= 60 OR p.text ~ '[.:;?!|=]')";

type Found = Passage & { score: number; hits: number; similarity: number; own: boolean };

/**
 * Looks for passages two ways, by shared words and by meaning, and ranks the results of both
 * together. `score` and `hits` describe the words; `similarity` the meaning, and is 0 when
 * the model server is not there to compare it.
 */
export async function searchText(db: Db, user: User, asked: string, limit = 5) {
  // Only for "what is X" questions: in longer ones the extra words would dilute the match.
  const definition =
    /^\s*(what\s+(is|are|does)|define|meaning of|tell me about|explain)\b/i.test(asked) && asked.split(/\s+/).length <= 6;
  const question = definition
    ? [asked, ...TERMS.filter(([term]) => term.test(asked)).map(([, words]) => words)].join(" ")
    : asked;
  // Without the model server, search carries on with words alone.
  const vector = config.modelUrl
    ? await embed([asked], "query").then(([first]) => first, () => null)
    : null;

  const select = (where: string, order: string) =>
    db.query<Found>(
      `WITH q AS (
         SELECT tsvector_to_array(to_tsvector('english', $3)) AS words,
                replace(plainto_tsquery('english', $3)::text, '&', '|')::tsquery AS query
       )
       SELECT ${columns}, p.customer_id = $1 AS own, m.hits,
              m.hits::float / greatest(cardinality(q.words), 1) AS score,
              coalesce(1 - (p.embedding <=> $5::vector), 0) AS similarity
         FROM q, passages p
         JOIN source_files f ON f.id = p.file_id
         CROSS JOIN LATERAL (
           SELECT count(*)::int AS hits FROM unnest(tsvector_to_array(p.search)) w
            WHERE w IN (SELECT unnest(tsvector_to_array(to_tsvector('english', $3))))
         ) m
        WHERE f.status = 'ready' AND p.customer_id IN ($1, 'shared') AND f.access_group = ANY($2)
          AND p.row_no IS NULL AND ${NOT_A_TITLE} AND ${where}
        ORDER BY ${order}
        LIMIT $4`,
      [user.customer_id, user.access_groups, question, limit, vector],
    );

  // The organisation's own files win over the public library when both match about as well.
  const own = "CASE WHEN p.customer_id = $1 THEN";
  const byWords = await select(
    "p.search @@ q.query",
    `m.hits::float / greatest(cardinality(q.words), 1) + ${own} 0.2 ELSE 0 END DESC,
       ts_rank_cd(p.search, q.query) DESC, p.id`,
  );
  if (!vector) return byWords.rows;
  const byMeaning = await select(
    "p.embedding IS NOT NULL",
    `(p.embedding <=> $5::vector) - ${own} 0.05 ELSE 0 END, p.id`,
  );

  // A passage sharing most of the question's words keeps its place. Meaning fills the rest, so
  // a question worded differently from the file still finds it.
  const strong = byWords.rows.filter((item) => item.score >= 0.4);
  const merged = new Map<string, Found>();
  for (const item of [...strong, ...byMeaning.rows, ...byWords.rows]) merged.set(item.id, item);
  // The organisation's own files come first when they are nearly as close as anything else.
  const closest = Math.max(0, ...[...merged.values()].map((item) => item.similarity));
  const preferred = (item: Found) => item.own && item.similarity >= Math.max(RELEVANT, closest - OWN_MARGIN);
  return [...merged.values()].sort((a, b) => Number(preferred(b)) - Number(preferred(a))).slice(0, limit);
}

/** Spreadsheet rows that start with the given column, such as "factor_code DIESEL |". */
export async function findRows(db: Db, user: User, prefix: string, contains = "") {
  const like = (value: string) => value.replace(/[\\%_]/g, "\\$&");
  const result = await db.query<Passage>(
    `SELECT ${columns} ${visible} AND p.row_no IS NOT NULL AND p.text LIKE $3 AND p.text LIKE $4
      ORDER BY p.id DESC LIMIT 500`,
    [user.customer_id, user.access_groups, `${like(prefix)}%`, `%${like(contains)}%`],
  );
  return result.rows;
}

/** Returns null when the quote is not word for word in the passage. */
export function toSource(id: number, passage: Passage, quote: string): AnswerSource | null {
  if (!quote || !passage.text.includes(quote)) return null;
  const row = passage.row_no;
  return {
    id,
    file_id: passage.file_id,
    file: passage.file_name,
    sha256: passage.sha256,
    page: row === null ? passage.page : null,
    sheet: passage.sheet,
    row,
    section: passage.section,
    quote,
    open_url: `/api/files/${passage.file_id}/view?page=${passage.page}${row === null ? "" : `&row=${row}`}`,
    checked: true,
  };
}
