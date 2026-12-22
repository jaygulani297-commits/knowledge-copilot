import type {
  AccessGroup,
  Dataset,
  DatasetVersion,
  DatasetWarning,
  ExamplePage,
  ExampleInput,
  ExampleStatus,
  FileKind,
  SourceFile,
  TrainingExample,
  UploadResult,
  User,
} from "@/types/api";
import { MAX_UPLOAD_BYTES, UPLOAD_KINDS } from "@/features/datasets/upload-rules";
import type { StoredFile } from "../fixtures/files";
import { HttpError, notFound, requireAdmin, type Route } from "../router";
import { logActivity, newId, store, type StoredVersion } from "../store";

const PROCESSING_MS = 4000;
const PERSONAL_DATA = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\+?\d[\d\s-]{8,}\d/g;
const HIDDEN_INSTRUCTION = /ignore (all|any|your|the)?\s*(previous |prior )?(instructions|rules)/i;

export function findDataset(id: string, user: User) {
  const dataset = store.datasets.find((item) => item.id === id && item.customer_id === user.customer_id);
  if (!dataset) throw notFound("data set");
  return dataset;
}

function versionsOf(datasetId: string) {
  return store.versions
    .filter((item) => item.dataset_id === datasetId)
    .sort((a, b) => b.version - a.version);
}

const isReady = (version: StoredVersion) => version.ready_at <= Date.now();
const examplesOf = (datasetId: string) =>
  store.examples.filter((item) => item.dataset_id === datasetId && item.status !== "removed");

function toDataset(id: string, user: User): Dataset {
  const dataset = findDataset(id, user);
  const [latest] = versionsOf(id);
  return {
    id,
    name: dataset.name,
    description: dataset.description,
    latest_version: latest?.version ?? 0,
    status: !latest || isReady(latest) ? "ready" : "processing",
    file_count: latest?.file_ids.length ?? 0,
    example_count: examplesOf(id).length,
    updated_at: latest?.created_at ?? new Date().toISOString(),
  };
}

function toVersion(version: StoredVersion): DatasetVersion {
  const { file_ids, ready_at, pages_skipped, personal_data_masked, ...rest } = version;
  const files = store.files.filter((file) => file_ids.includes(file.id));
  return {
    ...rest,
    status: ready_at <= Date.now() ? "ready" : "processing",
    files: files.map(toPublicFile),
    summary: {
      files: files.length,
      pages: files.reduce((sum, file) => sum + file.page_count, 0),
      pages_skipped,
      examples: examplesOf(version.dataset_id).length,
      personal_data_masked,
      duplicates_removed: 0,
    },
  };
}

export function toPublicFile(file: StoredFile): SourceFile {
  const { customer_id: _customer, dataset_id: _dataset, ...rest } = file;
  return rest;
}

async function sha256(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readText(file: StoredFile, text: string) {
  const warnings: DatasetWarning[] = [];
  let masked = 0;
  text.split(/\n+/).forEach((line) => {
    if (!line.trim()) return;
    if (HIDDEN_INSTRUCTION.test(line)) {
      warnings.push({
        file_name: file.file_name,
        location: "Page 1",
        kind: "hidden_instruction",
        message: "A line tries to give the assistant orders. It is left out of search and training.",
      });
      return;
    }
    const clean = line.trim().replace(PERSONAL_DATA, () => {
      masked += 1;
      return "[masked]";
    });
    store.passages.push({ file_id: file.id, page: 1, section: null, sheet: null, row: null, text: clean });
  });
  return { warnings, masked };
}

async function upload(datasetId: string, request: Request, user: User): Promise<UploadResult> {
  const dataset = findDataset(datasetId, user);
  const form = await request.formData();
  const uploads = form.getAll("files").filter((item): item is File => item instanceof File);
  const access = (form.get("access_group") ?? "all_staff") as AccessGroup;
  if (uploads.length === 0) throw new HttpError(400, "no_files", "Choose at least one file.");

  for (const file of uploads) {
    const kind = file.name.split(".").pop()?.toLowerCase() as FileKind;
    if (!UPLOAD_KINDS.includes(kind)) {
      throw new HttpError(415, "file_type", `${file.name} is not a supported file type.`);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new HttpError(413, "file_size", `${file.name} is larger than 25 MB.`);
    }
  }

  const [latest] = versionsOf(datasetId);
  const fileIds = [...(latest?.file_ids ?? [])];
  const warnings = [...(latest?.warnings ?? [])];
  let masked = latest?.personal_data_masked ?? 0;
  const added: string[] = [];
  const unchanged: string[] = [];

  for (const item of uploads) {
    const bytes = await item.arrayBuffer();
    const hash = await sha256(bytes);
    if (store.files.some((file) => fileIds.includes(file.id) && file.sha256 === hash)) {
      unchanged.push(item.name);
      continue;
    }
    const stored: StoredFile = {
      id: newId("f"),
      customer_id: user.customer_id,
      dataset_id: datasetId,
      file_name: item.name,
      kind: item.name.split(".").pop()?.toLowerCase() as FileKind,
      sha256: hash,
      size_bytes: item.size,
      page_count: 1,
      access_group: access,
      used_for_training: access === "all_staff",
      uploaded_by: user.name,
      uploaded_at: new Date().toISOString(),
    };
    store.files.push(stored);
    fileIds.push(stored.id);
    added.push(item.name);

    if (["md", "txt"].includes(stored.kind)) {
      const result = readText(stored, new TextDecoder().decode(bytes));
      warnings.push(...result.warnings);
      masked += result.masked;
    } else {
      warnings.push({
        file_name: item.name,
        location: null,
        kind: "unreadable",
        message: "The demo only reads new TXT and MD files. The backend will read this type.",
      });
    }
  }

  if (added.length === 0) {
    return { processing_job_id: null, version: latest?.version ?? 0, added, unchanged };
  }
  const version: StoredVersion = {
    id: newId("dv"),
    dataset_id: datasetId,
    version: (latest?.version ?? 0) + 1,
    created_at: new Date().toISOString(),
    created_by: user.name,
    ready_at: Date.now() + PROCESSING_MS,
    file_ids: fileIds,
    pages_skipped: latest?.pages_skipped ?? 0,
    personal_data_masked: masked,
    warnings,
  };
  store.versions.push(version);
  logActivity(user, "Uploaded files", dataset.name, `${added.length} added, now version ${version.version}`);
  return { processing_job_id: newId("proc"), version: version.version, added, unchanged };
}

function findExample(id: string, user: User) {
  const example = store.examples.find((item) => item.id === id);
  if (!example) throw notFound("example");
  findDataset(example.dataset_id, user);
  return example;
}

function validateExample(input: Partial<ExampleInput>) {
  if (!input.question?.trim() || !input.answer?.trim()) {
    throw new HttpError(400, "invalid_example", "An example needs a question and an answer.");
  }
}

const PAGE_SIZE = 50;

/** The cursor is the id of the last example already sent. */
function pageOfExamples(datasetId: string, query: URLSearchParams): ExamplePage {
  const term = query.get("q")?.toLowerCase() ?? "";
  const status = query.get("status");
  const matches = store.examples.filter(
    (item) =>
      item.dataset_id === datasetId &&
      (!status || item.status === status) &&
      `${item.question} ${item.answer} ${item.source_file}`.toLowerCase().includes(term),
  );
  const cursor = query.get("cursor");
  const start = cursor ? matches.findIndex((item) => item.id === cursor) + 1 : 0;
  const items = matches.slice(start, start + PAGE_SIZE);
  return {
    items,
    total: matches.length,
    next_cursor: start + PAGE_SIZE < matches.length ? items.at(-1)!.id : null,
  };
}

export const datasetRoutes: Route[] = [
  {
    method: "GET",
    path: "/datasets",
    handler: ({ user, store }) => {
      requireAdmin(user);
      return store.datasets
        .filter((item) => item.customer_id === user.customer_id)
        .map((item) => toDataset(item.id, user));
    },
  },
  {
    method: "POST",
    path: "/datasets",
    handler: async ({ request, user, store }) => {
      requireAdmin(user);
      const { name, description = "" } = (await request.json()) as { name: string; description?: string };
      if (!name?.trim()) throw new HttpError(400, "invalid_name", "Give the data set a name.");
      const id = newId("ds");
      store.datasets.push({ id, customer_id: user.customer_id, name: name.trim(), description });
      logActivity(user, "Created a data set", name.trim());
      return toDataset(id, user);
    },
  },
  {
    method: "GET",
    path: "/datasets/:id",
    handler: ({ params, user }) => {
      requireAdmin(user);
      return toDataset(params.id, user);
    },
  },
  {
    method: "GET",
    path: "/datasets/:id/versions",
    handler: ({ params, user }) => {
      requireAdmin(user);
      findDataset(params.id, user);
      return versionsOf(params.id).map(toVersion);
    },
  },
  {
    method: "POST",
    path: "/datasets/:id/files",
    handler: ({ params, request, user }) => {
      requireAdmin(user);
      return upload(params.id, request, user);
    },
  },
  {
    method: "GET",
    path: "/datasets/:id/examples",
    handler: ({ params, query, user }) => {
      requireAdmin(user);
      findDataset(params.id, user);
      return pageOfExamples(params.id, query);
    },
  },
  {
    method: "POST",
    path: "/datasets/:id/examples",
    handler: async ({ params, request, user, store }) => {
      requireAdmin(user);
      findDataset(params.id, user);
      const input = (await request.json()) as ExampleInput;
      validateExample(input);
      const example: TrainingExample = {
        id: newId("ex"),
        dataset_id: params.id,
        question: input.question,
        answer: input.answer,
        source_file: input.source_file || "None",
        location: input.location || "No source",
        quote: input.quote ?? "",
        origin: "uploaded",
        status: "kept",
        split: "train",
      };
      store.examples.unshift(example);
      return example;
    },
  },
  {
    method: "PATCH",
    path: "/examples/:id",
    handler: async ({ params, request, user }) => {
      requireAdmin(user);
      const example = findExample(params.id, user);
      const patch = (await request.json()) as Partial<ExampleInput> & { status?: ExampleStatus };
      const next = {
        question: patch.question ?? example.question,
        answer: patch.answer ?? example.answer,
        quote: patch.quote ?? example.quote,
        status: patch.status ?? example.status,
      };
      validateExample(next);
      return Object.assign(example, next);
    },
  },
];
