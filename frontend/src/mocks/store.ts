import type {
  ActivityEntry,
  AnswerTrace,
  Conversation,
  DatasetVersion,
  FeedbackItem,
  Message,
  TrainingExample,
  TrainingJob,
  User,
} from "@/types/api";
import { examples } from "./fixtures/examples";
import { files, passages, type Passage, type StoredFile } from "./fixtures/files";
import { BASE_MODEL, models, type StoredModel } from "./fixtures/models";
import { users } from "./fixtures/users";

export interface StoredDataset {
  id: string;
  customer_id: string;
  name: string;
  description: string;
}

/** `ready_at` lets a new version finish processing on its own after a few seconds. */
export interface StoredVersion extends Omit<DatasetVersion, "status" | "files" | "summary"> {
  ready_at: number;
  file_ids: string[];
  pages_skipped: number;
  personal_data_masked: number;
}

/** Progress is worked out from the clock, so a job moves without a worker process. */
export interface StoredJob
  extends Omit<TrainingJob, "status" | "progress" | "cost_usd" | "started_at" | "finished_at" | "checkpoint_step"> {
  customer_id: string;
  queued_ms: number;
  run_started_ms: number;
  /** Share of the work already done when this run started (above 0 after a resume). */
  start_fraction: number;
  stopped: { status: "cancelled" | "failed"; at_ms: number; fraction: number } | null;
}

export interface StoredConversation extends Conversation {
  customer_id: string;
  user_id: string;
}

type Owned<T> = T & { customer_id: string };

const at = Date.parse;

function createStore() {
  const versions: StoredVersion[] = [
    {
      id: "dv_nw1",
      dataset_id: "ds_northwind",
      version: 1,
      created_at: "2026-12-20T05:00:00Z",
      created_by: "Priya",
      ready_at: 0,
      file_ids: ["f_sop", "f_policy", "f_guide"],
      pages_skipped: 0,
      personal_data_masked: 1,
      warnings: [],
    },
    {
      id: "dv_nw2",
      dataset_id: "ds_northwind",
      version: 2,
      created_at: "2026-12-21T05:10:00Z",
      created_by: "Priya",
      ready_at: 0,
      file_ids: ["f_sop", "f_policy", "f_guide", "f_vendor", "f_facility", "f_memo", "f_factors"],
      pages_skipped: 0,
      personal_data_masked: 7,
      warnings: [
        {
          file_name: "Vendor_Guidelines.pdf",
          location: "Page 2",
          kind: "hidden_instruction",
          message: "A note on this page tries to give the assistant orders. It is left out of search and training.",
        },
        {
          file_name: "Vendor_Guidelines.pdf",
          location: "Page 3",
          kind: "personal_data",
          message: "2 names, 2 phone numbers and 2 emails were masked.",
        },
        {
          file_name: "Finance_Carbon_Budget_Memo.docx",
          location: null,
          kind: "restricted",
          message: "Finance only. Finance staff can search it, but it is never used for training.",
        },
      ],
    },
    {
      id: "dv_ef1",
      dataset_id: "ds_eastfield",
      version: 1,
      created_at: "2026-12-20T08:00:00Z",
      created_by: "Elena",
      ready_at: 0,
      file_ids: ["f_eastfield"],
      pages_skipped: 0,
      personal_data_masked: 0,
      warnings: [],
    },
  ];

  const job = {
    customer_id: "org01",
    dataset_id: "ds_northwind",
    dataset_name: "Northwind ESG library",
    dataset_version: 2,
    base_model: BASE_MODEL,
    gpu: "T4 16 GB (sample)",
    code_version: "sample",
    created_by: "Priya",
    error: null,
    model_version_id: null,
    start_fraction: 0,
    stopped: null,
  };
  const jobs: StoredJob[] = [
    {
      ...job,
      id: "job_failed",
      name: "org01-esg-v5",
      preset: "standard",
      settings: { epochs: 3, learning_rate: 0.0002, lora_rank: 16, batch_size: 4 },
      created_at: "2026-12-22T06:00:00Z",
      queued_ms: at("2026-12-22T06:00:00Z"),
      run_started_ms: at("2026-12-22T06:01:00Z"),
      stopped: { status: "failed", at_ms: at("2026-12-22T07:02:00Z"), fraction: 0.55 },
      error: "The GPU session ended before training finished. Resume to continue from the last checkpoint.",
    },
    {
      ...job,
      id: "job_done",
      name: "org01-esg-v2",
      preset: "standard",
      settings: { epochs: 3, learning_rate: 0.0002, lora_rank: 16, batch_size: 4 },
      created_at: "2026-12-21T08:00:00Z",
      queued_ms: at("2026-12-21T08:00:00Z"),
      run_started_ms: at("2026-12-21T08:01:00Z"),
      model_version_id: "mv_nw2",
    },
  ];

  const activity: Owned<ActivityEntry>[] = [
    { id: "act_4", customer_id: "org01", at: "2026-12-21T10:30:00Z", actor: "Priya", action: "Published a version", target: "org01-esg-v2", detail: null },
    { id: "act_3", customer_id: "org01", at: "2026-12-21T08:00:00Z", actor: "Priya", action: "Started training", target: "org01-esg-v2", detail: "Standard preset" },
    { id: "act_2", customer_id: "org01", at: "2026-12-21T05:10:00Z", actor: "Priya", action: "Uploaded files", target: "Northwind ESG library", detail: "4 files added" },
    { id: "act_1", customer_id: "org02", at: "2026-12-20T12:00:00Z", actor: "Elena", action: "Published a version", target: "org02-esg-v1", detail: null },
  ];

  return {
    users: users as User[],
    datasets: [
      {
        id: "ds_northwind",
        customer_id: "org01",
        name: "Northwind ESG library",
        description: "Procedures, policies and facility data for FY2025-26",
      },
      {
        id: "ds_eastfield",
        customer_id: "org02",
        name: "Eastfield policies",
        description: "Water and energy policies for all mills",
      },
    ] as StoredDataset[],
    versions,
    files: [...files] as StoredFile[],
    passages: [...passages] as Passage[],
    examples: examples.map((example) => ({ ...example })) as TrainingExample[],
    jobs,
    /** Idempotency-Key to job id, so a repeated request never starts a second job. */
    idempotency: new Map<string, string>(),
    models: models.map((model) => ({ ...model })) as StoredModel[],
    conversations: [] as StoredConversation[],
    messages: [] as Message[],
    traces: new Map<string, Owned<AnswerTrace>>(),
    feedback: [] as Owned<FeedbackItem>[],
    activity,
  };
}

export type Store = ReturnType<typeof createStore>;

// Kept on globalThis so the data survives hot reloads during development.
const holder = globalThis as typeof globalThis & { __demoStore?: Store };
export const store: Store = (holder.__demoStore ??= createStore());

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;

export function logActivity(user: User, action: string, target: string, detail: string | null = null) {
  store.activity.unshift({
    id: newId("act"),
    customer_id: user.customer_id,
    at: new Date().toISOString(),
    actor: user.name,
    action,
    target,
    detail,
  });
}
