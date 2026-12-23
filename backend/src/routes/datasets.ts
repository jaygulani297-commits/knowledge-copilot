import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { Router } from "express";
import multer from "multer";
import type { AccessGroup, Dataset, DatasetVersion, ExamplePage, User } from "@contract";
import { config } from "../config";
import { asCustomer, logActivity, newId, type Db } from "../db";
import { adminOf, HttpError, limited, notFound, param, text } from "../http";
import { rateLimit } from "../limits";

const KINDS = ["pdf", "docx", "xlsx", "csv", "md", "txt", "jsonl"];
const ACCESS_GROUPS: AccessGroup[] = ["all_staff", "finance", "operations"];
const PAGE_SIZE = 50;

const uploads = multer({
  dest: join(config.storageDir, "tmp"),
  limits: { fileSize: 25 * 1024 * 1024, files: 20, fields: 5 },
});

export const datasets = Router();

export async function findDataset(db: Db, id: string, lock = false) {
  const result = await db.query(
    `SELECT id, name, description, created_at FROM datasets WHERE id = $1 ${lock ? "FOR UPDATE" : ""}`,
    [id],
  );
  if (!result.rows[0]) throw notFound("data set");
  return result.rows[0] as { id: string; name: string; description: string; created_at: Date };
}

async function versionsOf(db: Db, datasetId: string): Promise<DatasetVersion[]> {
  const versions = await db.query(
    "SELECT * FROM dataset_versions WHERE dataset_id = $1 ORDER BY version DESC LIMIT 50",
    [datasetId],
  );
  const files = await db.query(
    "SELECT * FROM source_files WHERE dataset_id = $1 ORDER BY uploaded_at, file_name",
    [datasetId],
  );
  const counts = await db.query<{ file_id: string | null; count: number }>(
    `SELECT file_id, count(*)::int AS count FROM training_examples
      WHERE dataset_id = $1 AND status <> 'removed' GROUP BY file_id`,
    [datasetId],
  );

  return versions.rows.map((version) => {
    const own = files.rows.filter((file) => version.file_ids.includes(file.id));
    const sum = (key: string) => own.reduce((total, file) => total + file[key], 0);
    const status = own.some((file) => file.status === "failed")
      ? "failed"
      : own.some((file) => file.status === "processing")
        ? "processing"
        : "ready";
    return {
      id: version.id,
      dataset_id: datasetId,
      version: version.version,
      status,
      created_at: version.created_at.toISOString(),
      created_by: version.created_by,
      summary: {
        files: own.length,
        pages: sum("page_count"),
        pages_skipped: sum("pages_skipped"),
        examples: counts.rows
          .filter((row) => row.file_id === null || version.file_ids.includes(row.file_id))
          .reduce((total, row) => total + row.count, 0),
        personal_data_masked: sum("personal_data_masked"),
        duplicates_removed: sum("duplicates_removed"),
      },
      warnings: own.flatMap((file) => [
        ...file.warnings,
        ...(file.used_for_training
          ? []
          : [
              {
                file_name: file.file_name,
                location: null,
                kind: "restricted",
                message: "Restricted. Its access group can search it, but it is never used for training.",
              },
            ]),
      ]),
      files: own.map((file) => ({
        id: file.id,
        file_name: file.file_name,
        kind: file.kind,
        sha256: file.sha256,
        size_bytes: Number(file.size_bytes),
        page_count: file.page_count,
        access_group: file.access_group,
        used_for_training: file.used_for_training,
        uploaded_by: file.uploaded_by,
        uploaded_at: file.uploaded_at.toISOString(),
      })),
    };
  });
}

async function toDataset(db: Db, id: string): Promise<Dataset> {
  const dataset = await findDataset(db, id);
  const [latest] = await versionsOf(db, id);
  return {
    id,
    name: dataset.name,
    description: dataset.description,
    latest_version: latest?.version ?? 0,
    status: latest?.status ?? "ready",
    file_count: latest?.summary.files ?? 0,
    example_count: latest?.summary.examples ?? 0,
    updated_at: latest?.created_at ?? dataset.created_at.toISOString(),
  };
}

datasets.get("/datasets", async (_request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const rows = await db.query<{ id: string }>("SELECT id FROM datasets ORDER BY created_at DESC LIMIT 100");
      const list: Dataset[] = [];
      for (const row of rows.rows) list.push(await toDataset(db, row.id));
      return list;
    }),
  );
});

datasets.post("/datasets", async (request, response) => {
  const user = adminOf(response);
  const name = limited(request.body?.name, "name", 80);
  const description = limited(request.body?.description, "description", 200);
  if (!name) throw new HttpError(400, "invalid_name", "Give the data set a name.");
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const id = newId("ds");
      await db.query("INSERT INTO datasets (id, customer_id, name, description) VALUES ($1,$2,$3,$4)", [
        id,
        user.customer_id,
        name,
        description,
      ]);
      await logActivity(db, user, "Created a data set", name);
      return toDataset(db, id);
    }),
  );
});

datasets.get("/datasets/:id", async (request, response) => {
  const user = adminOf(response);
  response.json(await asCustomer(user.customer_id, (db) => toDataset(db, param(request, "id"))));
});

datasets.get("/datasets/:id/versions", async (request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      await findDataset(db, param(request, "id"));
      return versionsOf(db, param(request, "id"));
    }),
  );
});

export async function storeUpload(user: User, datasetId: string, files: Express.Multer.File[], access: AccessGroup) {
  return asCustomer(user.customer_id, async (db) => {
    // Locking the data set stops two uploads from taking the same version number.
    const dataset = await findDataset(db, datasetId, true);
    const latest = (
      await db.query(
        "SELECT version, file_ids FROM dataset_versions WHERE dataset_id = $1 ORDER BY version DESC LIMIT 1",
        [datasetId],
      )
    ).rows[0] as { version: number; file_ids: string[] } | undefined;

    // A failed file is dropped, so uploading it again is a fresh attempt.
    await db.query("DELETE FROM source_files WHERE dataset_id = $1 AND status = 'failed'", [datasetId]);
    const kept = (await db.query("SELECT id, sha256 FROM source_files WHERE dataset_id = $1", [datasetId]))
      .rows as { id: string; sha256: string }[];
    const fileIds = (latest?.file_ids ?? []).filter((id) => kept.some((file) => file.id === id));
    const hashes = new Set(kept.map((file) => file.sha256));
    const added: string[] = [];
    const unchanged: string[] = [];
    let jobId: string | null = null;

    const folder = join(config.storageDir, user.customer_id);
    await mkdir(folder, { recursive: true });

    for (const file of files) {
      // Multer reads names as latin1. The stored path never uses the uploaded name.
      const fileName = basename(Buffer.from(file.originalname, "latin1").toString("utf8")).slice(0, 200);
      const sha256 = createHash("sha256").update(await readFile(file.path)).digest("hex");
      if (hashes.has(sha256)) {
        unchanged.push(fileName);
        continue;
      }
      hashes.add(sha256);
      const id = newId("f");
      const path = join(folder, id);
      await rename(file.path, path);
      await db.query(
        `INSERT INTO source_files (id, customer_id, dataset_id, file_name, kind, sha256, size_bytes,
           access_group, used_for_training, storage_path, uploaded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, user.customer_id, datasetId, fileName, fileName.split(".").pop()!.toLowerCase(), sha256,
          file.size, access, access === "all_staff", path, user.name],
      );
      const job = await db.query(
        `INSERT INTO jobs (customer_id, kind, payload, idempotency_key)
         VALUES ($1, 'ingest', $2, $3) RETURNING id`,
        [user.customer_id, { file_id: id }, `ingest:${id}`],
      );
      jobId = `job_${job.rows[0].id}`;
      fileIds.push(id);
      added.push(fileName);
    }

    const version = (latest?.version ?? 0) + (added.length ? 1 : 0);
    if (added.length) {
      await db.query(
        `INSERT INTO dataset_versions (id, customer_id, dataset_id, version, file_ids, created_by)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [newId("dv"), user.customer_id, datasetId, version, fileIds, user.name],
      );
      await logActivity(db, user, "Uploaded files", dataset.name, `${added.length} added, now version ${version}`);
    }
    return { processing_job_id: jobId, version, added, unchanged };
  });
}

datasets.post("/datasets/:id/files", rateLimit(10, 30), uploads.array("files"), async (request, response) => {
  const files = (request.files ?? []) as Express.Multer.File[];
  try {
    const user = adminOf(response);
    const access = (text(request.body?.access_group) || "all_staff") as AccessGroup;
    if (!ACCESS_GROUPS.includes(access)) {
      throw new HttpError(400, "access_group", "Choose who can see these files.");
    }
    if (files.length === 0) throw new HttpError(400, "no_files", "Choose at least one file.");
    for (const file of files) {
      if (!KINDS.includes(file.originalname.split(".").pop()?.toLowerCase() ?? "")) {
        throw new HttpError(415, "file_type", `${file.originalname} is not a supported file type.`);
      }
    }
    response.status(202).json(await storeUpload(user, param(request, "id"), files, access));
  } finally {
    await Promise.all(files.map((file) => rm(file.path, { force: true })));
  }
});

// ---- Training examples

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const exampleColumns = "id, dataset_id, question, answer, source_file, location, quote, origin, status, split";

datasets.get("/datasets/:id/examples", async (request, response) => {
  const user = adminOf(response);
  const term = text(request.query.q).slice(0, 200);
  const status = text(request.query.status);
  const cursor = text(request.query.cursor);
  response.json(
    await asCustomer(user.customer_id, async (db): Promise<ExamplePage> => {
      await findDataset(db, param(request, "id"));
      const values = [param(request, "id"), `%${escapeLike(term)}%`, status];
      const where = `dataset_id = $1 AND (question || ' ' || answer || ' ' || source_file) ILIKE $2
        AND ($3 = '' OR status = $3)`;
      const total = await db.query(`SELECT count(*)::int AS n FROM training_examples WHERE ${where}`, values);
      const rows = await db.query(
        `SELECT ${exampleColumns} FROM training_examples
          WHERE ${where} AND ($4 = '' OR seq < (SELECT seq FROM training_examples WHERE id = $4))
          ORDER BY seq DESC LIMIT ${PAGE_SIZE + 1}`,
        [...values, cursor],
      );
      const items = rows.rows.slice(0, PAGE_SIZE);
      return {
        items,
        total: total.rows[0].n,
        next_cursor: rows.rows.length > PAGE_SIZE ? items.at(-1).id : null,
      };
    }),
  );
});

datasets.post("/datasets/:id/examples", async (request, response) => {
  const user = adminOf(response);
  const body = request.body ?? {};
  const question = limited(body.question, "question", 1000);
  const answer = limited(body.answer, "answer", 4000);
  if (!question || !answer) {
    throw new HttpError(400, "invalid_example", "An example needs a question and an answer.");
  }
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      await findDataset(db, param(request, "id"));
      const result = await db.query(
        `INSERT INTO training_examples (id, customer_id, dataset_id, question, answer, source_file,
           location, quote, origin, status, split)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'uploaded','kept','train') RETURNING ${exampleColumns}`,
        [newId("ex"), user.customer_id, param(request, "id"), question, answer,
          limited(body.source_file, "file name", 200) || "None",
          limited(body.location, "location", 100) || "No source",
          limited(body.quote, "quote", 2000)],
      );
      return result.rows[0];
    }),
  );
});

datasets.patch("/examples/:id", async (request, response) => {
  const user = adminOf(response);
  const body = request.body ?? {};
  const status = text(body.status) || null;
  if (status && !["pending", "kept", "removed"].includes(status)) {
    throw new HttpError(400, "status", "Unknown status.");
  }
  const change = (value: unknown, field: string, max: number) =>
    value === undefined ? null : limited(value, field, max);
  const question = change(body.question, "question", 1000);
  const answer = change(body.answer, "answer", 4000);
  if (question === "" || answer === "") {
    throw new HttpError(400, "invalid_example", "An example needs a question and an answer.");
  }
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const result = await db.query(
        `UPDATE training_examples SET question = coalesce($2, question), answer = coalesce($3, answer),
           quote = coalesce($4, quote), status = coalesce($5, status)
         WHERE id = $1 RETURNING ${exampleColumns}`,
        [param(request, "id"), question, answer, change(body.quote, "quote", 2000), status],
      );
      if (!result.rows[0]) throw notFound("example");
      return result.rows[0];
    }),
  );
});
