import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { config } from "../config";
import { asCustomer, owner } from "../db";
import { compare, score } from "../eval/run";
import { BASE_MODEL, PRESETS, SHARED_MODEL, USD_PER_GPU_HOUR } from "./common";
import { writeTrainingData } from "./data";

class Cancelled extends Error {}

const log = (jobId: string, message: string) =>
  owner.query("UPDATE training_jobs SET logs = logs || $2::jsonb WHERE id = $1", [
    jobId,
    JSON.stringify([{ at: new Date().toISOString(), message }]),
  ]);

const cancelled = async (jobId: string) =>
  (await owner.query("SELECT cancel_requested FROM training_jobs WHERE id = $1", [jobId])).rows[0]?.cancel_requested ?? true;

/** Runs the trainer and records what it reports. Cancel stops it; the checkpoint stays for resume. */
async function train(job: Record<string, any>, folder: string, out: string) {
  const s = job.settings;
  const child = spawn(
    config.pythonBin,
    ["-m", "kc_ml.train.local", "--data", folder, "--out", out,
      "--init", join(config.modelsDir, SHARED_MODEL, "adapter"),
      "--epochs", String(s.epochs), "--learning-rate", String(s.learning_rate),
      "--lora-rank", String(s.lora_rank), "--batch-size", String(s.batch_size)],
    // No database addresses or secrets reach the trainer.
    { cwd: config.mlDir, env: { PATH: process.env.PATH, HOME: process.env.HOME, HF_HUB_OFFLINE: "1" } },
  );
  let errors = "";
  child.stderr.on("data", (chunk) => (errors = (errors + chunk).slice(-4000)));
  let stopped = false;
  const watch = setInterval(async () => {
    await owner.query("UPDATE jobs SET locked_at = now() WHERE kind = 'train' AND status = 'running' AND payload->>'job_id' = $1", [job.id]);
    if (await cancelled(job.id)) {
      stopped = true;
      child.kill("SIGTERM");
    }
  }, 2000);

  let total = 0;
  let sha256 = "";
  const exit = new Promise<number | null>((done) => child.on("close", done));
  for await (const line of createInterface({ input: child.stdout })) {
    if (!line.startsWith("{")) continue;
    const event = JSON.parse(line);
    if (event.type === "start") {
      total = event.total_steps;
      await owner.query("UPDATE training_jobs SET total_steps = $2, gpu = $3 WHERE id = $1", [
        job.id, total, event.device === "mps" ? "Apple GPU (local)" : event.device === "cuda" ? "CUDA GPU" : "CPU",
      ]);
      await log(job.id, event.resumed_from
        ? `Resumed from checkpoint at step ${event.resumed_from}`
        : `Loaded ${BASE_MODEL} with the shared add-on. Training on ${event.examples} examples`);
    } else if (event.type === "step") {
      await owner.query(
        `UPDATE training_jobs SET progress = $2, loss = loss || $3::jsonb,
           cost_usd = extract(epoch FROM now() - started_at) / 3600 * $4 WHERE id = $1`,
        [job.id, Math.floor((90 * event.step) / total),
          JSON.stringify([{ step: event.step, train_loss: event.loss, eval_loss: null }]), USD_PER_GPU_HOUR],
      );
    } else if (event.type === "eval") {
      await owner.query(
        `UPDATE training_jobs SET loss = (SELECT coalesce(jsonb_agg(
             CASE WHEN (p->>'step')::int = $2 THEN p || jsonb_build_object('eval_loss', $3::float) ELSE p END), '[]')
           FROM jsonb_array_elements(loss) p) WHERE id = $1`,
        [job.id, event.step, event.eval_loss],
      );
    } else if (event.type === "checkpoint") {
      await owner.query("UPDATE training_jobs SET checkpoint_step = $2 WHERE id = $1", [job.id, event.step]);
      await log(job.id, `Saved checkpoint at step ${event.step}`);
    } else if (event.type === "done") {
      sha256 = event.sha256;
    }
  }
  const code = await exit;
  clearInterval(watch);
  if (stopped) throw new Cancelled();
  if (code !== 0 || !sha256) {
    console.error(errors);
    throw new Error(errors.includes("out of memory") ? "The GPU ran out of memory." : "The trainer stopped unexpectedly.");
  }
  return sha256;
}

async function run(jobId: string) {
  const job = (await owner.query("SELECT * FROM training_jobs WHERE id = $1", [jobId])).rows[0];
  if (!job || job.status === "completed" || job.cancel_requested) return;
  await owner.query("UPDATE training_jobs SET status = 'running', started_at = coalesce(started_at, now()) WHERE id = $1", [jobId]);

  const modelId = `mv_${jobId.slice(4)}`;
  const out = resolve(config.modelsDir, modelId);
  const folder = join(config.storageDir, "training", jobId);
  try {
    // A resume keeps the data it started with.
    if (!existsSync(join(folder, "train.jsonl"))) {
      const size = await writeTrainingData(job.customer_id, job.file_ids, job.dataset_id, PRESETS[job.preset as "quick"].maxExtra, folder);
      await log(jobId, `Prepared ${size.train} training and ${size.val} validation rows (${size.own} from your data)`);
    }
    const sha256 = await train(job, folder, out);

    await owner.query("UPDATE training_jobs SET status = 'evaluating', progress = 92 WHERE id = $1", [jobId]);
    await log(jobId, "Running the test questions on all versions");
    const current = (
      await owner.query(
        `SELECT id, name, customer_id, sha256 FROM model_versions WHERE is_default AND customer_id IN ($1, 'shared')
          ORDER BY customer_id = 'shared' LIMIT 1`,
        [job.customer_id],
      )
    ).rows[0];
    const result = await compare(
      job.customer_id,
      { adapter: { id: modelId, sha256 }, name: job.name },
      current ? { adapter: { id: current.id, sha256: current.sha256 }, name: current.name, label: current.customer_id === "shared" ? "Shared ESG model" : "Published now" } : null,
    );
    if (await cancelled(jobId)) throw new Cancelled();
    const { runs, ...comparison } = result;
    await asCustomer(job.customer_id, (db) =>
      db.query(
        `INSERT INTO model_versions (id, customer_id, name, base_model, dataset_name, dataset_version, file_ids,
           job_id, scores, comparison, sha256, trained_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
        [modelId, job.customer_id, job.name, job.base_model, job.dataset_name, job.dataset_version, job.file_ids,
          jobId, score(runs.at(-1)!.results), JSON.stringify(comparison), sha256, job.created_by],
      ),
    );
    await owner.query(
      `UPDATE training_jobs SET status = 'completed', progress = 100, finished_at = now(), model_version_id = $2,
         cost_usd = extract(epoch FROM now() - started_at) / 3600 * $3 WHERE id = $1`,
      [jobId, modelId, USD_PER_GPU_HOUR],
    );
    await log(jobId, "Finished. The new version was saved as a draft");
  } catch (error) {
    const stop = error instanceof Cancelled;
    console.error(jobId, stop ? "cancelled" : error);
    await owner.query("UPDATE training_jobs SET status = $2, finished_at = now(), error = $3 WHERE id = $1", [
      jobId, stop ? "cancelled" : "failed", stop ? null : (error as Error).message,
    ]);
    await log(jobId, stop ? "Cancelled. Resume continues from the last checkpoint" : `Stopped: ${(error as Error).message}`);
  }
}

/** One job at a time per GPU. Customers with nothing running go first, so one cannot block the rest. */
export async function runOneTrainingJob() {
  const claimed = await owner.query<{ id: string; payload: { job_id: string } }>(
    `UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
      WHERE id = (
        SELECT id FROM jobs j
         WHERE kind = 'train' AND (status = 'queued' OR (status = 'running' AND locked_at < now() - interval '2 minutes'))
         ORDER BY (SELECT count(*) FROM jobs r WHERE r.kind = 'train' AND r.status = 'running' AND r.customer_id = j.customer_id), id
         FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING id, payload`,
  );
  const job = claimed.rows[0];
  if (!job) return false;
  await run(job.payload.job_id);
  await owner.query("UPDATE jobs SET status = 'done' WHERE id = $1", [job.id]);
  return true;
}

