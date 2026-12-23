/**
 * The contract between the web app and the API. The demo API and the Express
 * backend both return these shapes. Field names follow the assignment (snake_case).
 */

export type Role = "platform_admin" | "customer_admin" | "member";
export type AccessGroup = "all_staff" | "finance" | "operations";

export interface User {
  id: string;
  name: string;
  title: string;
  role: Role;
  customer_id: string;
  customer_name: string;
  access_groups: AccessGroup[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; request_id: string };
}

/* ---------- Data sets ---------- */

export type FileKind = "pdf" | "docx" | "xlsx" | "csv" | "md" | "txt" | "jsonl";

export interface SourceFile {
  id: string;
  file_name: string;
  kind: FileKind;
  sha256: string;
  size_bytes: number;
  page_count: number;
  access_group: AccessGroup;
  /** Restricted files stay searchable but are never used for training. */
  used_for_training: boolean;
  uploaded_by: string;
  uploaded_at: string;
}

export interface DatasetWarning {
  file_name: string;
  location: string | null;
  kind: "hidden_instruction" | "personal_data" | "restricted" | "unreadable";
  message: string;
}

export interface DatasetSummary {
  files: number;
  pages: number;
  pages_skipped: number;
  examples: number;
  personal_data_masked: number;
  duplicates_removed: number;
}

export type DatasetVersionStatus = "processing" | "ready" | "failed";

export interface DatasetVersion {
  id: string;
  dataset_id: string;
  version: number;
  status: DatasetVersionStatus;
  created_at: string;
  created_by: string;
  summary: DatasetSummary;
  warnings: DatasetWarning[];
  files: SourceFile[];
}

export interface Dataset {
  id: string;
  name: string;
  description: string;
  latest_version: number;
  status: DatasetVersionStatus;
  file_count: number;
  example_count: number;
  updated_at: string;
}

export interface UploadResult {
  processing_job_id: string | null;
  version: number;
  added: string[];
  unchanged: string[];
}

/** What deleting a file takes with it. Shown before the admin confirms. */
export interface DeleteImpact {
  file_name: string;
  examples: number;
  model_versions: { id: string; name: string; is_default: boolean }[];
  running_jobs: string[];
}

export type ExampleStatus = "pending" | "kept" | "removed";
export type ExampleOrigin = "generated" | "uploaded" | "feedback";
export type ExampleSplit = "train" | "test";

export interface TrainingExample {
  id: string;
  dataset_id: string;
  question: string;
  answer: string;
  source_file: string;
  location: string;
  quote: string;
  origin: ExampleOrigin;
  status: ExampleStatus;
  split: ExampleSplit;
}

export interface ExampleInput {
  question: string;
  answer: string;
  source_file: string;
  location: string;
  quote: string;
}

export interface ExamplePage {
  items: TrainingExample[];
  /** Number of examples that match the search and filter, across all pages. */
  total: number;
  next_cursor: string | null;
}

/* ---------- Training ---------- */

export type Preset = "quick" | "standard";
export type JobStatus =
  | "queued"
  | "running"
  | "evaluating"
  | "completed"
  | "failed"
  | "cancelled";

export interface TrainingSettings {
  epochs: number;
  learning_rate: number;
  lora_rank: number;
  batch_size: number;
}

export interface TrainingEstimate {
  preset: Preset;
  settings: TrainingSettings;
  examples: number;
  minutes: number;
  cost_usd: number;
  quota: { used: number; limit: number };
}

export interface LossPoint {
  step: number;
  train_loss: number;
  eval_loss: number | null;
}

export interface TrainingJob {
  id: string;
  name: string;
  dataset_id: string;
  dataset_name: string;
  dataset_version: number;
  base_model: string;
  preset: Preset;
  settings: TrainingSettings;
  status: JobStatus;
  /** 0 to 100 */
  progress: number;
  gpu: string;
  code_version: string;
  cost_usd: number;
  created_by: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  checkpoint_step: number | null;
  error: string | null;
  model_version_id: string | null;
}

export interface TrainingJobDetail extends TrainingJob {
  total_steps: number;
  loss: LossPoint[];
  logs: { at: string; message: string }[];
}

export interface CreateTrainingJob {
  dataset_id: string;
  dataset_version: number;
  preset: Preset;
  settings: TrainingSettings;
}

/* ---------- Model versions ---------- */

export type ModelStatus = "draft" | "published" | "retired";

/** Percentages from 0 to 100, except leaks, which is a count. */
export interface Scores {
  correct: number;
  supported: number;
  not_found: number;
  refusal: number;
  leaks: number;
}

export interface ModelVersion {
  id: string;
  name: string;
  /** True for the ESG model every customer starts from. */
  shared: boolean;
  is_default: boolean;
  base_model: string;
  dataset_name: string;
  dataset_version: number;
  job_id: string | null;
  status: ModelStatus;
  scores: Scores;
  sha256: string;
  trained_by: string;
  created_at: string;
  published_at: string | null;
  /** Set when the version must never be published again, such as after its data was deleted. */
  blocked_reason: string | null;
}

export interface GateResult {
  passed: boolean;
  /** Leaks can never be overridden. */
  can_override: boolean;
  reasons: string[];
}

export interface ExampleAnswer {
  question: string;
  type: string;
  expected: string;
  answers: { version: string; answer: string; correct: boolean }[];
}

export interface ModelComparison {
  model: ModelVersion;
  test_questions: number;
  columns: { label: string; version: string; scores: Scores }[];
  gate: GateResult;
  examples: ExampleAnswer[];
}

/* ---------- Chat ---------- */

export type AnswerStatus =
  | "answered"
  | "partial"
  | "not_found"
  | "needs_clarification"
  | "declined";

export interface AnswerSource {
  id: number;
  file_id: string;
  file: string;
  sha256: string;
  page: number | null;
  sheet: string | null;
  row: number | null;
  section: string | null;
  quote: string;
  open_url: string;
  checked: boolean;
}

export interface HelperCall {
  name: string;
  inputs: { label: string; value: string; source_id: number | null }[];
  result: string;
}

export type FeedbackRating = "up" | "down";

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  /** Set on assistant messages only. */
  status?: AnswerStatus;
  model_version?: string;
  sources?: AnswerSource[];
  helper_calls?: HelperCall[];
  request_id?: string;
  /** The AI was slow or down, so this answer only quotes the sources. */
  degraded?: boolean;
  feedback?: { rating: FeedbackRating; reason: string } | null;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export type AnswerStage = "searching" | "writing" | "checking";

/** Server-sent events returned by POST /api/conversations/{id}/messages. */
export type ChatEvent =
  | { type: "stage"; stage: AnswerStage }
  | { type: "token"; text: string }
  | { type: "done"; user_message: Message; message: Message }
  | { type: "error"; message: string };

export interface FilePage {
  file: SourceFile;
  page: number;
  sheet: string | null;
  blocks: { section: string | null; row: number | null; text: string }[];
}

/* ---------- Admin ---------- */

export interface AnswerTrace {
  message_id: string;
  request_id: string;
  question: string;
  model_version: string;
  asked_at: string;
  retrieved: { file: string; location: string; score: number; used: boolean }[];
  checks: { name: string; passed: boolean; detail: string }[];
  timings: { step: string; ms: number }[];
}

export interface UsageReport {
  totals: {
    questions: number;
    not_found_rate: number;
    p95_ms: number;
    helpful_rate: number;
    ai_cost_usd: number;
    errors: number;
  };
  daily: { date: string; questions: number }[];
  recent: {
    message_id: string;
    question: string;
    status: AnswerStatus;
    model_version: string;
    ms: number;
    asked_at: string;
  }[];
}

export interface CustomerUsage {
  customer_id: string;
  name: string;
  users: number;
  datasets: number;
  models: number;
  questions: number;
  training_jobs: number;
}

/** A training run as the platform team sees it: the run, never the customer's data. */
export interface PlatformRun {
  id: string;
  customer_name: string;
  model: string;
  preset: Preset;
  status: JobStatus;
  gpu: string;
  code_version: string;
  cost_usd: number;
  started_by: string;
  created_at: string;
  minutes: number | null;
  version_status: ModelStatus | null;
  correct: number | null;
}

/** Training and version actions across organisations. */
export interface PlatformAuditEntry {
  id: string;
  at: string;
  customer_name: string;
  actor: string;
  action: string;
  target: string;
}

export interface PlatformTraining {
  runs: PlatformRun[];
  audit: PlatformAuditEntry[];
}

export interface ActivityEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  detail: string | null;
}

export interface FeedbackItem {
  id: string;
  message_id: string;
  question: string;
  answer: string;
  rating: FeedbackRating;
  reason: string;
  user: string;
  created_at: string;
  used_for_training: boolean;
}
