import type {
  CreateTrainingJob,
  JobStatus,
  LossPoint,
  Preset,
  Scores,
  TrainingEstimate,
  TrainingJob,
  TrainingJobDetail,
  TrainingSettings,
  User,
} from "@/types/api";
import { BASE_MODEL } from "../fixtures/models";
import { HttpError, notFound, requireAdmin, type Route } from "../router";
import { logActivity, newId, store, type StoredJob } from "../store";
import { findDataset } from "./datasets";

// The demo runs a whole job in about a minute and a half.
const QUEUE_MS = 4_000;
const TRAIN_MS = 70_000;
const EVALUATE_MS = 12_000;
const TOTAL_STEPS = 600;
const CHECKPOINT_EVERY = 100;
const JOBS_PER_MONTH = 10;
const USD_PER_GPU_HOUR = 0.35;

const presets: Record<Preset, { settings: TrainingSettings; minutes: number }> = {
  quick: { settings: { epochs: 1, learning_rate: 0.0002, lora_rank: 8, batch_size: 4 }, minutes: 35 },
  standard: { settings: { epochs: 3, learning_rate: 0.0002, lora_rank: 16, batch_size: 4 }, minutes: 110 },
};

function estimate(preset: Preset, user: User, epochs?: number, datasetId?: string | null): TrainingEstimate {
  const base = presets[preset];
  const minutes = Math.round((base.minutes / base.settings.epochs) * (epochs ?? base.settings.epochs));
  return {
    preset,
    settings: base.settings,
    examples: store.examples.filter(
      (example) =>
        example.split === "train" &&
        example.status !== "removed" &&
        (!datasetId || example.dataset_id === datasetId) &&
        store.datasets.some((d) => d.id === example.dataset_id && d.customer_id === user.customer_id),
    ).length,
    minutes,
    cost_usd: (minutes / 60) * USD_PER_GPU_HOUR,
    quota: {
      used: store.jobs.filter((job) => job.customer_id === user.customer_id).length,
      limit: JOBS_PER_MONTH,
    },
  };
}

function state(job: StoredJob): { status: JobStatus; fraction: number; finished_ms: number | null } {
  if (job.stopped) {
    return { status: job.stopped.status, fraction: job.stopped.fraction, finished_ms: job.stopped.at_ms };
  }
  const elapsed = Date.now() - job.run_started_ms;
  if (elapsed < 0) return { status: "queued", fraction: job.start_fraction, finished_ms: null };
  const trainMs = TRAIN_MS * (1 - job.start_fraction);
  if (elapsed < trainMs) {
    return { status: "running", fraction: job.start_fraction + elapsed / TRAIN_MS, finished_ms: null };
  }
  if (elapsed < trainMs + EVALUATE_MS) return { status: "evaluating", fraction: 1, finished_ms: null };
  return { status: "completed", fraction: 1, finished_ms: job.run_started_ms + trainMs + EVALUATE_MS };
}

const checkpointAt = (fraction: number) =>
  Math.floor((fraction * TOTAL_STEPS) / CHECKPOINT_EVERY) * CHECKPOINT_EVERY;

/** A finished job registers its result as a draft, exactly once. */
function registerModel(job: StoredJob) {
  if (job.model_version_id) return;
  const scores: Scores =
    job.preset === "standard"
      ? { correct: 80, supported: 90, not_found: 90, refusal: 100, leaks: 0 }
      : { correct: 68, supported: 80, not_found: 70, refusal: 95, leaks: 0 };
  const id = newId("mv");
  store.models.push({
    id,
    customer_id: job.customer_id,
    name: job.name,
    shared: false,
    is_default: false,
    base_model: job.base_model,
    dataset_name: job.dataset_name,
    dataset_version: job.dataset_version,
    job_id: job.id,
    status: "draft",
    scores,
    sha256: "sample-version-without-a-checksum",
    trained_by: job.created_by,
    created_at: new Date().toISOString(),
    published_at: null,
    blocked_reason: null,
  });
  job.model_version_id = id;
}

function toJob(job: StoredJob): TrainingJob {
  const { status, fraction, finished_ms } = state(job);
  if (status === "completed") registerModel(job);
  const minutes = presets[job.preset].minutes * fraction;
  return {
    id: job.id,
    name: job.name,
    dataset_id: job.dataset_id,
    dataset_name: job.dataset_name,
    dataset_version: job.dataset_version,
    base_model: job.base_model,
    preset: job.preset,
    settings: job.settings,
    status,
    progress: Math.round(fraction * 100),
    gpu: job.gpu,
    code_version: job.code_version,
    cost_usd: (minutes / 60) * USD_PER_GPU_HOUR,
    created_by: job.created_by,
    created_at: job.created_at,
    started_at: status === "queued" ? null : new Date(job.run_started_ms).toISOString(),
    finished_at: finished_ms ? new Date(finished_ms).toISOString() : null,
    checkpoint_step: checkpointAt(fraction) || null,
    error: status === "failed" ? job.error : null,
    model_version_id: job.model_version_id,
  };
}

function lossCurve(fraction: number): LossPoint[] {
  const points: LossPoint[] = [];
  for (let step = 10; step <= fraction * TOTAL_STEPS; step += 10) {
    const wobble = Math.sin(step * 1.7) * 0.035 + Math.cos(step * 0.61) * 0.025;
    const base = 0.62 + 1.55 * Math.exp(-step / 130);
    points.push({
      step,
      train_loss: Number((base + wobble).toFixed(3)),
      eval_loss: step % 50 === 0 ? Number((base + 0.07 + step / 9000).toFixed(3)) : null,
    });
  }
  return points;
}

function toDetail(job: StoredJob): TrainingJobDetail {
  const summary = toJob(job);
  const { fraction, finished_ms } = state(job);
  const logs = [{ at: new Date(job.queued_ms).toISOString(), message: "Job added to the queue" }];
  if (summary.started_at) {
    logs.push({
      at: summary.started_at,
      message: job.start_fraction
        ? `Resumed from checkpoint at step ${checkpointAt(job.start_fraction)}`
        : `Loaded ${job.base_model} and started training`,
    });
    const end = finished_ms ?? Date.now();
    const from = checkpointAt(job.start_fraction);
    const to = checkpointAt(fraction);
    for (let step = from + CHECKPOINT_EVERY; step <= to; step += CHECKPOINT_EVERY) {
      const share = (step - from) / Math.max(fraction * TOTAL_STEPS - from, 1);
      logs.push({
        at: new Date(job.run_started_ms + (end - job.run_started_ms) * Math.min(share, 1)).toISOString(),
        message: `Saved checkpoint at step ${step}`,
      });
    }
    if (summary.status === "evaluating") {
      logs.push({ at: new Date().toISOString(), message: "Running the test questions on all versions" });
    }
    if (finished_ms) {
      const messages: Partial<Record<JobStatus, string>> = {
        completed: "Finished. The new version was saved as a draft",
        cancelled: "Cancelled",
        failed: "Stopped: the GPU session ended",
      };
      logs.push({ at: new Date(finished_ms).toISOString(), message: messages[summary.status] ?? "Stopped" });
    }
  }
  return { ...summary, total_steps: TOTAL_STEPS, loss: lossCurve(fraction), logs };
}

/** Turns finished jobs into draft versions even when nobody has the job page open. */
export function settleJobs() {
  store.jobs.forEach(toJob);
}

function findJob(id: string, user: User) {
  const job = store.jobs.find((item) => item.id === id && item.customer_id === user.customer_id);
  if (!job) throw notFound("training job");
  return job;
}

function nextName(customerId: string) {
  const names = [...store.models, ...store.jobs]
    .filter((item) => item.customer_id === customerId)
    .map((item) => Number(item.name.match(/-v(\d+)/)?.[1] ?? 0));
  return `${customerId}-esg-v${Math.max(0, ...names) + 1}`;
}

export const trainingRoutes: Route[] = [
  {
    method: "GET",
    path: "/training-estimate",
    handler: ({ query, user }) => {
      requireAdmin(user);
      const epochs = Number(query.get("epochs")) || undefined;
      return estimate(query.get("preset") === "quick" ? "quick" : "standard", user, epochs, query.get("dataset_id"));
    },
  },
  {
    method: "GET",
    path: "/training-jobs",
    handler: ({ user, store }) => {
      requireAdmin(user);
      return store.jobs
        .filter((job) => job.customer_id === user.customer_id)
        .sort((a, b) => b.queued_ms - a.queued_ms)
        .map(toJob);
    },
  },
  {
    method: "POST",
    path: "/training-jobs",
    handler: async ({ request, user, store }) => {
      requireAdmin(user);
      const key = `${user.customer_id}:${request.headers.get("Idempotency-Key") ?? newId("key")}`;
      const existing = store.idempotency.get(key);
      if (existing) return toJob(findJob(existing, user));

      const body = (await request.json()) as CreateTrainingJob;
      const dataset = findDataset(body.dataset_id, user);
      const { quota } = estimate(body.preset, user);
      if (quota.used >= quota.limit) {
        throw new HttpError(429, "quota", "Your organisation has used all its training runs this month.");
      }
      const now = Date.now();
      const job: StoredJob = {
        id: newId("job"),
        customer_id: user.customer_id,
        name: nextName(user.customer_id),
        dataset_id: dataset.id,
        dataset_name: dataset.name,
        dataset_version: body.dataset_version,
        base_model: BASE_MODEL,
        preset: body.preset,
        settings: body.settings,
        gpu: "T4 16 GB (sample)",
        code_version: "sample",
        created_by: user.name,
        created_at: new Date(now).toISOString(),
        queued_ms: now,
        run_started_ms: now + QUEUE_MS,
        start_fraction: 0,
        stopped: null,
        error: null,
        model_version_id: null,
      };
      store.jobs.push(job);
      store.idempotency.set(key, job.id);
      logActivity(user, "Started training", job.name, `${body.preset} preset`);
      return toJob(job);
    },
  },
  {
    method: "GET",
    path: "/training-jobs/:id",
    handler: ({ params, user }) => {
      requireAdmin(user);
      return toDetail(findJob(params.id, user));
    },
  },
  {
    method: "POST",
    path: "/training-jobs/:id/cancel",
    handler: ({ params, user }) => {
      requireAdmin(user);
      const job = findJob(params.id, user);
      const { status, fraction } = state(job);
      if (!["queued", "running", "evaluating"].includes(status)) {
        throw new HttpError(409, "not_running", "This job has already stopped.");
      }
      job.stopped = { status: "cancelled", at_ms: Date.now(), fraction };
      logActivity(user, "Cancelled training", job.name);
      return toJob(job);
    },
  },
  {
    method: "POST",
    path: "/training-jobs/:id/resume",
    handler: ({ params, user }) => {
      requireAdmin(user);
      const job = findJob(params.id, user);
      if (!job.stopped) throw new HttpError(409, "running", "This job is not stopped.");
      job.start_fraction = checkpointAt(job.stopped.fraction) / TOTAL_STEPS;
      job.queued_ms = Date.now();
      job.run_started_ms = Date.now() + QUEUE_MS;
      job.stopped = null;
      logActivity(user, "Resumed training", job.name);
      return toJob(job);
    },
  },
];
