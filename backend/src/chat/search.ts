import type { AnswerSource, User } from "@contract";
import type { Db } from "../db";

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

const columns = `p.id, p.file_id, f.file_name, f.sha256, p.page, p.sheet, p.row_no, p.section, p.text`;

/** Customer and access group are filtered before anything is searched. $1 and $2 are reserved. */
const visible = `FROM passages p JOIN source_files f ON f.id = p.file_id
  WHERE f.status = 'ready' AND p.customer_id IN ($1, 'shared') AND f.access_group = ANY($2)`;

export async function searchText(db: Db, user: User, question: string, limit = 5) {
  const result = await db.query<Passage & { score: number; hits: number }>(
    `WITH q AS (
       SELECT tsvector_to_array(to_tsvector('english', $3)) AS words,
              replace(plainto_tsquery('english', $3)::text, '&', '|')::tsquery AS query
     )
     SELECT ${columns}, m.hits, m.hits::float / greatest(cardinality(q.words), 1) AS score
       FROM q, passages p
       JOIN source_files f ON f.id = p.file_id
       CROSS JOIN LATERAL (
         SELECT count(*)::int AS hits FROM unnest(tsvector_to_array(p.search)) w
          WHERE w IN (SELECT unnest(tsvector_to_array(to_tsvector('english', $3))))
       ) m
      WHERE f.status = 'ready' AND p.customer_id IN ($1, 'shared') AND f.access_group = ANY($2)
        AND p.row_no IS NULL AND p.search @@ q.query
      ORDER BY score DESC, ts_rank_cd(p.search, q.query) DESC, p.id
      LIMIT $4`,
    [user.customer_id, user.access_groups, question, limit],
  );
  return result.rows;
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
