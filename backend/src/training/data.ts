import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { NOT_FOUND } from "../chat/answer";
import { asCustomer } from "../db";
import { testQuestions } from "../eval/run";

interface Row {
  kind: "answer" | "not_found" | "clarify" | "knowledge" | "text";
  user: string;
  answer: string;
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
function overlap(a: Set<string>, b: Set<string>) {
  const same = [...a].filter((word) => b.has(word)).length;
  return same / (a.size + b.size - same || 1);
}

/** The same layout as ml/kc_ml/train/prompts.py. */
const prompt = (question: string, source: string) => `Sources:\n[1] ${source}\n\nQuestion: ${question}`;

/**
 * Writes train.jsonl and val.jsonl for one job: this customer's own examples from the chosen
 * data set version, some "not found" cases, and a sample of the shared data so the model
 * does not forget it. Restricted files and test questions never go in.
 */
export async function writeTrainingData(customerId: string, fileIds: string[], datasetId: string, extra: number, folder: string) {
  const examples = await asCustomer(customerId, async (db) =>
    (
      await db.query(
        `SELECT e.question, e.answer, e.quote,
           coalesce((SELECT p.text FROM passages p WHERE p.file_id = e.file_id AND e.quote <> ''
                      AND strpos(p.text, e.quote) > 0 ORDER BY p.id LIMIT 1), nullif(e.quote, '')) AS passage
         FROM training_examples e LEFT JOIN source_files f ON f.id = e.file_id
        WHERE e.dataset_id = $1 AND e.split = 'train' AND e.status <> 'removed'
          AND (e.file_id IS NULL OR (f.used_for_training AND e.file_id = ANY($2)))
        ORDER BY e.seq`,
        [datasetId, fileIds],
      )
    ).rows as { question: string; answer: string; quote: string; passage: string | null }[],
  );
  const tests = (await testQuestions(customerId)).map((item) => words(item.question));
  const usable = examples.filter((item) => tests.every((test) => overlap(words(item.question), test) < 0.6));

  const train: Row[] = [];
  const val: Row[] = [];
  usable.forEach((item, i) => {
    const out = parseInt(hash(item.question).slice(0, 2), 16) % 10 === 0 ? val : train;
    if (!item.passage) {
      out.push({ kind: "knowledge", user: item.question, answer: item.answer });
      return;
    }
    const answer = /\[\d+\]/.test(item.answer) ? item.answer : `${item.answer} [1]`;
    out.push({ kind: "answer", user: prompt(item.question, item.passage.slice(0, 1800)), answer });
    const other = usable[(i + 3) % usable.length];
    if (i % 6 === 0 && other.passage && other.passage !== item.passage) {
      out.push({ kind: "not_found", user: prompt(item.question, other.passage.slice(0, 1800)), answer: NOT_FOUND });
    }
  });

  const shared = await readFile(new URL("../../../data/training/shared/train.jsonl", import.meta.url), "utf8").catch(() => "");
  const replay = shared.split("\n").filter(Boolean)
    .map((line) => ({ line, key: hash(line) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(0, extra)
    .map((item) => JSON.parse(item.line) as Row);
  train.push(...replay);

  await mkdir(folder, { recursive: true });
  const jsonl = (rows: Row[]) => rows.map((row) => JSON.stringify(row)).join("\n");
  await writeFile(join(folder, "train.jsonl"), jsonl(train));
  await writeFile(join(folder, "val.jsonl"), jsonl(val));
  return { own: usable.length, train: train.length, val: val.length };
}
