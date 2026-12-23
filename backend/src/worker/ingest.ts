import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { config } from "../config";
import { asCustomer, newId, owner } from "../db";
import { generateExamples } from "../training/generate";

const run = promisify(execFile);

interface Job {
  id: string;
  customer_id: string;
  kind: "ingest" | "generate";
  payload: { file_id: string };
  attempts: number;
}

interface Parsed {
  page_count: number;
  pages_skipped: number;
  duplicates_removed: number;
  personal_data_masked: number;
  warnings: unknown[];
  passages: { text: string; page: number; section: string | null; sheet: string | null; row: number | null }[];
  pairs: Record<string, string>[];
}

const MAX_ATTEMPTS = 3;

/** A file that can never be read. Retrying would not help. */
class Rejected extends Error {}

async function parse(path: string, fileName: string): Promise<Parsed> {
  try {
    const { stdout } = await run(config.pythonBin, ["-m", "kc_ml.ingest", path, fileName], {
      cwd: config.mlDir,
      // The parser reads untrusted files, so it gets no keys or database addresses.
      env: { PATH: process.env.PATH },
      timeout: 120_000,
      maxBuffer: 200 * 1024 * 1024,
    });
    return JSON.parse(stdout) as Parsed;
  } catch (error) {
    const { code, stdout } = error as { code?: number; stdout?: string };
    if (code === 2 && stdout) throw new Rejected(JSON.parse(stdout).error);
    throw error;
  }
}

/** One in ten questions is held out for testing. The same question always lands on the same side. */
const splitOf = (question: string) =>
  createHash("sha256").update(question.trim().toLowerCase()).digest()[0] % 10 === 0 ? "test" : "train";

async function save(job: Job, parsed: Parsed, fileName: string) {
  await asCustomer(job.customer_id, async (db) => {
    const fileId = job.payload.file_id;
    const file = await db.query("SELECT dataset_id FROM source_files WHERE id = $1 FOR UPDATE", [fileId]);
    // Deleted while it was being read.
    if (!file.rows[0]) return;
    // Running a job twice must not double anything.
    await db.query("DELETE FROM passages WHERE file_id = $1", [fileId]);
    await db.query("DELETE FROM training_examples WHERE file_id = $1 AND origin = 'uploaded'", [fileId]);
    await db.query(
      `INSERT INTO passages (customer_id, file_id, page, sheet, row_no, section, text)
       SELECT $1, $2, page, sheet, "row", section, text FROM jsonb_to_recordset($3)
         AS p(page int, sheet text, "row" int, section text, text text)`,
      [job.customer_id, fileId, JSON.stringify(parsed.passages)],
    );
    for (const pair of parsed.pairs) {
      await db.query(
        `INSERT INTO training_examples (id, customer_id, dataset_id, file_id, question, answer,
           source_file, location, quote, origin, status, split)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'uploaded','pending',$10)`,
        [newId("ex"), job.customer_id, file.rows[0].dataset_id, fileId, pair.question, pair.answer,
          pair.source_file || fileName, pair.page ? `Page ${pair.page}` : "No source", pair.quote ?? "",
          pair.split === "test" || pair.split === "train" ? pair.split : splitOf(pair.question)],
      );
    }
    await db.query(
      `UPDATE source_files SET status = 'ready', page_count = $2, pages_skipped = $3,
         personal_data_masked = $4, duplicates_removed = $5, warnings = $6 WHERE id = $1`,
      [fileId, parsed.page_count, parsed.pages_skipped, parsed.personal_data_masked,
        parsed.duplicates_removed, JSON.stringify(parsed.warnings)],
    );
  });
}

/** Takes one job. SKIP LOCKED lets any number of workers share the queue. Returns false when idle. */
export async function runOneJob() {
  const claimed = await owner.query<Job>(
    `UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
      WHERE id = (
        SELECT id FROM jobs
         WHERE (kind = 'ingest' OR (kind = 'generate' AND $1)) AND ((status = 'queued' AND run_after <= now())
            OR (status = 'running' AND locked_at < now() - interval '30 minutes'))
         -- Reading a file comes before writing examples, so new files become searchable quickly.
         ORDER BY kind = 'generate', id FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING id, customer_id, kind, payload, attempts`,
    [config.modelUrl !== ""],
  );
  const job = claimed.rows[0];
  if (!job) return false;

  const finish = (status: string, error: string | null = null, delaySeconds = 0) =>
    owner.query(
      "UPDATE jobs SET status = $2, error = $3, run_after = now() + make_interval(secs => $4) WHERE id = $1",
      [job.id, status, error, delaySeconds],
    );
  if (job.kind === "generate") {
    try {
      const kept = await generateExamples(job.customer_id, job.payload.file_id);
      console.log(`job ${job.id}: ${kept} examples drafted`);
      await finish("done");
    } catch (error) {
      console.error(`job ${job.id} attempt ${job.attempts} failed:`, (error as Error).message);
      await finish(job.attempts < MAX_ATTEMPTS ? "queued" : "dead", (error as Error).message, 30);
    }
    return true;
  }
  const file = (
    await owner.query("SELECT file_name, storage_path FROM source_files WHERE id = $1 AND customer_id = $2", [
      job.payload.file_id,
      job.customer_id,
    ])
  ).rows[0];
  if (!file) {
    await finish("done");
    return true;
  }

  try {
    await save(job, await parse(file.storage_path, file.file_name), file.file_name);
    if (job.customer_id !== "shared") {
      await owner.query(
        `INSERT INTO jobs (customer_id, kind, payload, idempotency_key)
         VALUES ($1, 'generate', $2, $3) ON CONFLICT (idempotency_key) DO NOTHING`,
        [job.customer_id, job.payload, `generate:${job.payload.file_id}`],
      );
    }
    await finish("done");
  } catch (error) {
    const rejected = error instanceof Rejected;
    console.error(`job ${job.id} attempt ${job.attempts} failed:`, (error as Error).message);
    if (!rejected && job.attempts < MAX_ATTEMPTS) {
      await finish("queued", (error as Error).message, 5 * 4 ** job.attempts);
      return true;
    }
    // "dead" is the dead-letter queue: kept with its error for someone to look at.
    await finish("dead", (error as Error).message);
    const message = rejected ? (error as Error).message : "This file could not be processed.";
    await asCustomer(job.customer_id, (db) =>
      db.query("UPDATE source_files SET status = 'failed', warnings = $2 WHERE id = $1", [
        job.payload.file_id,
        JSON.stringify([{ file_name: file.file_name, location: null, kind: "unreadable", message }]),
      ]),
    );
  }
  return true;
}
