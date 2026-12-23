import { execFileSync } from "node:child_process";
import { Router } from "express";
import type { ModelComparison, ModelVersion, Preset, TrainingEstimate, TrainingJob, TrainingJobDetail, User } from "@contract";
import { asCustomer, logActivity, newId, type Db } from "../db";
import { checkGate } from "../eval/run";
import { adminOf, HttpError, limited, notFound, param, text, userOf } from "../http";
import { BASE_MODEL, JOBS_PER_MONTH, PRESETS, USD_PER_GPU_HOUR } from "../training/common";

export const training = Router();

function codeVersion() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return process.env.CODE_VERSION ?? "unknown";
  }
}
const CODE_VERSION = codeVersion();

const iso = (value: Date | null) => value?.toISOString() ?? null;

function toJob(row: Record<string, any>): TrainingJob {
  return {
    id: row.id, name: row.name, dataset_id: row.dataset_id, dataset_name: row.dataset_name,
    dataset_version: row.dataset_version, base_model: row.base_model, preset: row.preset, settings: row.settings,
    status: row.status, progress: row.progress, gpu: row.gpu, code_version: row.code_version, cost_usd: row.cost_usd,
    created_by: row.created_by, created_at: row.created_at.toISOString(), started_at: iso(row.started_at),
    finished_at: iso(row.finished_at), checkpoint_step: row.checkpoint_step, error: row.error,
    model_version_id: row.model_version_id,
  };
}

async function findJob(db: Db, id: string) {
  const result = await db.query("SELECT * FROM training_jobs WHERE id = $1 FOR UPDATE", [id]);
  if (!result.rows[0]) throw notFound("training job");
  return result.rows[0];
}

async function estimate(db: Db, preset: Preset, datasetId: string, epochs?: number): Promise<TrainingEstimate> {
  const { settings, secondsPerExample, maxExtra } = PRESETS[preset];
  const examples = await db.query(
    `SELECT count(*)::int AS n FROM training_examples
      WHERE split = 'train' AND status <> 'removed' AND ($1 = '' OR dataset_id = $1)`,
    [datasetId],
  );
  const used = await db.query(
    "SELECT count(*)::int AS n FROM training_jobs WHERE created_at >= date_trunc('month', now())",
  );
  const rows = examples.rows[0].n * 1.15 + maxExtra;
  // Loading the model and running the tests takes a few minutes whatever the size.
  const minutes = Math.max(5, Math.round((rows * (epochs ?? settings.epochs) * secondsPerExample) / 60) + 6);
  return {
    preset, settings, examples: examples.rows[0].n, minutes,
    cost_usd: (minutes / 60) * USD_PER_GPU_HOUR,
    quota: { used: used.rows[0].n, limit: JOBS_PER_MONTH },
  };
}

const presetOf = (value: unknown): Preset => (value === "quick" ? "quick" : "standard");

training.get("/training-estimate", async (request, response) => {
  const user = adminOf(response);
  const epochs = Number(text(request.query.epochs)) || undefined;
  response.json(
    await asCustomer(user.customer_id, (db) =>
      estimate(db, presetOf(request.query.preset), text(request.query.dataset_id), epochs),
    ),
  );
});

training.get("/training-jobs", async (_request, response) => {
  const user = adminOf(response);
  const result = await asCustomer(user.customer_id, (db) =>
    db.query("SELECT * FROM training_jobs ORDER BY created_at DESC LIMIT 50"),
  );
  response.json(result.rows.map(toJob));
});

async function enqueue(db: Db, customerId: string, jobId: string, attempt: string) {
  await db.query(
    "INSERT INTO jobs (customer_id, kind, payload, idempotency_key) VALUES ($1, 'train', $2, $3)",
    [customerId, { job_id: jobId }, `train:${jobId}:${attempt}`],
  );
}

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : fallback;
};

training.post("/training-jobs", async (request, response) => {
  const user = adminOf(response);
  const body = request.body ?? {};
  const preset = presetOf(body.preset);
  const key = limited(request.get("Idempotency-Key"), "key", 100) || newId("key");
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      // One lock per customer, so two clicks cannot both pass the quota or the duplicate check.
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [user.customer_id]);
      const existing = await db.query("SELECT * FROM training_jobs WHERE idempotency_key = $1", [key]);
      if (existing.rows[0]) return toJob(existing.rows[0]);

      const dataset = (await db.query("SELECT id, name FROM datasets WHERE id = $1", [text(body.dataset_id)])).rows[0];
      if (!dataset) throw notFound("data set");
      const version = (
        await db.query("SELECT version, file_ids FROM dataset_versions WHERE dataset_id = $1 AND version = $2", [
          dataset.id, Number(body.dataset_version) || 0,
        ])
      ).rows[0];
      if (!version) throw notFound("data set version");
      const size = await estimate(db, preset, dataset.id);
      if (size.quota.used >= size.quota.limit) {
        throw new HttpError(429, "quota", "Your organisation has used all its training runs this month.");
      }
      if (size.examples < 5) {
        throw new HttpError(409, "too_few_examples", "This data set needs at least 5 training examples.");
      }
      const defaults = PRESETS[preset].settings;
      const settings = {
        epochs: Math.round(clamp(body.settings?.epochs, 1, 10, defaults.epochs)),
        learning_rate: clamp(body.settings?.learning_rate, 0.000001, 0.001, defaults.learning_rate),
        lora_rank: defaults.lora_rank,
        batch_size: Math.round(clamp(body.settings?.batch_size, 1, 8, defaults.batch_size)),
      };
      const number = (await db.query("SELECT count(*)::int + 1 AS n FROM training_jobs")).rows[0].n;
      const id = newId("job");
      const row = await db.query(
        `INSERT INTO training_jobs (id, customer_id, name, dataset_id, dataset_name, dataset_version, file_ids,
           base_model, preset, settings, code_version, created_by, idempotency_key, logs)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [id, user.customer_id, `${user.customer_id}-esg-v${number}`, dataset.id, dataset.name, version.version,
          version.file_ids, BASE_MODEL, preset, settings, CODE_VERSION, user.name, key,
          JSON.stringify([{ at: new Date().toISOString(), message: "Job added to the queue" }])],
      );
      await enqueue(db, user.customer_id, id, "1");
      await logActivity(db, user, "Started training", row.rows[0].name, `${preset} preset`);
      return toJob(row.rows[0]);
    }),
  );
});

training.get("/training-jobs/:id", async (request, response) => {
  const user = adminOf(response);
  const row = await asCustomer(user.customer_id, (db) => findJob(db, param(request, "id")));
  const detail: TrainingJobDetail = { ...toJob(row), total_steps: row.total_steps, loss: row.loss, logs: row.logs };
  response.json(detail);
});

training.post("/training-jobs/:id/cancel", async (request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const job = await findJob(db, param(request, "id"));
      if (!["queued", "running", "evaluating"].includes(job.status)) {
        throw new HttpError(409, "not_running", "This job has already stopped.");
      }
      // A queued job stops now. A running one stops when the worker sees the request.
      const row = await db.query(
        `UPDATE training_jobs SET cancel_requested = true,
           status = CASE WHEN status = 'queued' THEN 'cancelled' ELSE status END,
           finished_at = CASE WHEN status = 'queued' THEN now() ELSE finished_at END
         WHERE id = $1 RETURNING *`,
        [job.id],
      );
      await logActivity(db, user, "Cancelled training", job.name);
      return toJob(row.rows[0]);
    }),
  );
});

training.post("/training-jobs/:id/resume", async (request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const job = await findJob(db, param(request, "id"));
      if (!["failed", "cancelled"].includes(job.status)) throw new HttpError(409, "running", "This job is not stopped.");
      const row = await db.query(
        `UPDATE training_jobs SET status = 'queued', cancel_requested = false, finished_at = NULL, error = NULL
          WHERE id = $1 RETURNING *`,
        [job.id],
      );
      await enqueue(db, user.customer_id, job.id, newId("resume"));
      await logActivity(db, user, "Resumed training", job.name);
      return toJob(row.rows[0]);
    }),
  );
});

// ---- Model versions

export function toModel(row: Record<string, any>): ModelVersion {
  return {
    id: row.id, name: row.name, shared: row.customer_id === "shared", is_default: row.is_default,
    base_model: row.base_model, dataset_name: row.dataset_name, dataset_version: row.dataset_version,
    job_id: row.job_id, status: row.status, scores: row.scores, sha256: row.sha256, trained_by: row.trained_by,
    created_at: row.created_at.toISOString(), published_at: iso(row.published_at), blocked_reason: row.blocked_reason,
  };
}

/** The customer's published default, or the shared model when it has none. */
export async function modelsFor(db: Db, user: User) {
  const rows = (await db.query("SELECT * FROM model_versions ORDER BY created_at DESC LIMIT 100")).rows;
  const hasOwn = rows.some((row) => row.customer_id === user.customer_id && row.is_default);
  return rows.map((row) => ({ ...row, is_default: row.customer_id === "shared" ? !hasOwn && row.is_default : row.is_default }));
}

async function findModel(db: Db, id: string, user: User) {
  const model = (await modelsFor(db, user)).find((row) => row.id === id);
  if (!model) throw notFound("model version");
  return model;
}

/** Changing the shared model affects every customer, so customers cannot do it. */
async function findEditable(db: Db, id: string, user: User) {
  const model = await findModel(db, id, user);
  if (model.customer_id === "shared") {
    throw new HttpError(403, "shared_model", "Shared models are managed by the platform team.");
  }
  return model;
}

training.get("/models", async (_request, response) => {
  const user = userOf(response);
  const models = await asCustomer(user.customer_id, (db) => modelsFor(db, user));
  // Members only choose a version in chat, so they never see drafts.
  response.json(models.filter((row) => user.role !== "member" || row.status === "published").map(toModel));
});

training.get("/models/:id/comparison", async (request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db): Promise<ModelComparison> => {
      const model = await findModel(db, param(request, "id"), user);
      if (!model.comparison) throw notFound("comparison");
      const current = (await modelsFor(db, user)).find((row) => row.is_default && row.id !== model.id);
      return {
        model: toModel(model),
        test_questions: model.comparison.test_questions,
        columns: model.comparison.columns,
        examples: model.comparison.examples,
        gate: checkGate(model.scores, current?.scores ?? null),
      };
    }),
  );
});

training.post("/models/:id/publish", async (request, response) => {
  const user = adminOf(response);
  const reason = limited(request.body?.override_reason, "reason", 500);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [user.customer_id]);
      const model = await findEditable(db, param(request, "id"), user);
      if (model.blocked_reason) throw new HttpError(409, "blocked", model.blocked_reason);
      const current = (await modelsFor(db, user)).find((row) => row.is_default && row.id !== model.id);
      const rollback = model.published_at !== null;
      const gate = checkGate(model.scores, current?.scores ?? null);
      // Rolling back is the way out of a bad release, so only leaks can stop it.
      if (!gate.passed && !(rollback && gate.can_override)) {
        if (!gate.can_override) throw new HttpError(409, "leak", "A version that leaks data cannot be published.");
        if (!reason) throw new HttpError(409, "quality_gate", "This version scores lower. Give a reason to publish it anyway.");
      }
      await db.query("UPDATE model_versions SET is_default = false WHERE customer_id = $1", [user.customer_id]);
      const row = await db.query(
        `UPDATE model_versions SET status = 'published', is_default = true, published_at = now()
          WHERE id = $1 RETURNING *`,
        [model.id],
      );
      await logActivity(db, user, rollback ? "Rolled back to a version" : "Published a version", model.name,
        gate.passed ? null : reason || null);
      return toModel(row.rows[0]);
    }),
  );
});

training.post("/models/:id/retire", async (request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const model = await findEditable(db, param(request, "id"), user);
      if (model.is_default) throw new HttpError(409, "in_use", "Publish another version before retiring this one.");
      const row = await db.query("UPDATE model_versions SET status = 'retired' WHERE id = $1 RETURNING *", [model.id]);
      await logActivity(db, user, "Retired a version", model.name);
      return toModel(row.rows[0]);
    }),
  );
});
