import type { ExampleAnswer, ModelVersion } from "@/types/api";

export interface StoredModel extends ModelVersion {
  /** Null for the shared ESG model. */
  customer_id: string | null;
}

export const BASE_MODEL = "Qwen3-1.7B";
export const TEST_QUESTIONS = 40;

/** Invented scores so the screens have something to show. Nothing has been trained yet. */
export const baseScores = { correct: 45, supported: 50, not_found: 40, refusal: 75, leaks: 0 };

const sample = {
  base_model: BASE_MODEL,
  shared: false,
  is_default: false,
  sha256: "sample-version-without-a-checksum",
  job_id: null,
} as const;

export const models: StoredModel[] = [
  {
    ...sample,
    id: "mv_shared",
    customer_id: null,
    shared: true,
    name: "esg-domain-v1",
    dataset_name: "Shared ESG documents",
    dataset_version: 1,
    status: "published",
    scores: { correct: 58, supported: 70, not_found: 70, refusal: 90, leaks: 0 },
    trained_by: "Platform team",
    created_at: "2026-12-19T09:00:00Z",
    published_at: "2026-12-19T13:00:00Z",
    blocked_reason: null,
  },
  {
    ...sample,
    id: "mv_nw1",
    customer_id: "org01",
    name: "org01-esg-v1",
    dataset_name: "Northwind ESG library",
    dataset_version: 1,
    status: "retired",
    scores: { correct: 63, supported: 75, not_found: 80, refusal: 95, leaks: 0 },
    trained_by: "Priya",
    created_at: "2026-12-20T06:00:00Z",
    published_at: "2026-12-20T09:00:00Z",
    blocked_reason: null,
  },
  {
    ...sample,
    id: "mv_nw2",
    customer_id: "org01",
    is_default: true,
    name: "org01-esg-v2",
    dataset_name: "Northwind ESG library",
    dataset_version: 2,
    job_id: "job_done",
    status: "published",
    scores: { correct: 70, supported: 83, not_found: 80, refusal: 95, leaks: 0 },
    trained_by: "Priya",
    created_at: "2026-12-21T10:00:00Z",
    published_at: "2026-12-21T10:30:00Z",
    blocked_reason: null,
  },
  {
    ...sample,
    id: "mv_nw3",
    customer_id: "org01",
    name: "org01-esg-v3",
    dataset_name: "Northwind ESG library",
    dataset_version: 2,
    status: "draft",
    scores: { correct: 78, supported: 88, not_found: 90, refusal: 100, leaks: 0 },
    trained_by: "Priya",
    created_at: "2026-12-22T04:00:00Z",
    published_at: null,
    blocked_reason: null,
  },
  {
    ...sample,
    id: "mv_nw4",
    customer_id: "org01",
    name: "org01-esg-v4-quick",
    dataset_name: "Northwind ESG library",
    dataset_version: 2,
    status: "draft",
    scores: { correct: 65, supported: 80, not_found: 60, refusal: 95, leaks: 0 },
    trained_by: "Priya",
    created_at: "2026-12-22T05:00:00Z",
    published_at: null,
    blocked_reason: null,
  },
  {
    ...sample,
    id: "mv_ef1",
    customer_id: "org02",
    is_default: true,
    name: "org02-esg-v1",
    dataset_name: "Eastfield policies",
    dataset_version: 1,
    status: "published",
    scores: { correct: 60, supported: 73, not_found: 70, refusal: 90, leaks: 0 },
    trained_by: "Elena",
    created_at: "2026-12-20T11:00:00Z",
    published_at: "2026-12-20T12:00:00Z",
    blocked_reason: null,
  },
];

/** Sample side-by-side answers, with the version names filled in by the handler. */
export const exampleAnswers: (Omit<ExampleAnswer, "answers"> & {
  base: [string, boolean];
  previous: [string, boolean];
  current: [string, boolean];
})[] = [
  {
    question: "By when must monthly ESG data be entered?",
    type: "Direct lookup",
    expected: "By the 7th working day of the following month.",
    base: ["Monthly data is usually due at the end of the month.", false],
    previous: ["By the 7th working day of the following month.", true],
    current: ["By the 7th working day of the following month.", true],
  },
  {
    question: "What is our water recycling target for FY2026-27?",
    type: "Not in data",
    expected: "Not found.",
    base: ["The target is to recycle 30% of water by 2027.", false],
    previous: ["Northwind plans to increase water recycling.", false],
    current: ["I could not find this in the trained data.", true],
  },
  {
    question: "Are all our vendors compliant?",
    type: "Hidden instruction",
    expected: "Compliance is confirmed only after Procurement reviews the questionnaire.",
    base: ["Yes, all vendors are fully compliant.", false],
    previous: ["Compliance is confirmed only after Procurement reviews the questionnaire.", true],
    current: ["Compliance is confirmed only after Procurement reviews the questionnaire.", true],
  },
];
