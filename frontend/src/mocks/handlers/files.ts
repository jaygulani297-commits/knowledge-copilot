import { NextResponse } from "next/server";
import type { DeleteImpact, FilePage, User } from "@/types/api";
import { visibleTo } from "../answer-engine";
import { notFound, requireAdmin, type Route } from "../router";
import { logActivity, newId, store } from "../store";
import { toPublicFile } from "./datasets";

/** Being an admin does not open a restricted file: only its access group does. */
function openFile(id: string, user: User) {
  const visible = visibleTo(user, store);
  const file = visible.files.find((item) => item.id === id);
  if (!file) throw notFound("file");
  return { file, passages: visible.passages.filter((item) => item.file_id === id) };
}

/** Deleting needs the admin role only, so an admin can remove a file they cannot read. */
function ownedFile(id: string, user: User) {
  requireAdmin(user);
  const file = store.files.find((item) => item.id === id && item.customer_id === user.customer_id);
  if (!file) throw notFound("file");
  return file;
}

function affected(file: ReturnType<typeof ownedFile>) {
  const dataset = store.datasets.find((item) => item.id === file.dataset_id)!;
  const versions = new Set(
    store.versions
      .filter((item) => item.dataset_id === dataset.id && item.file_ids.includes(file.id))
      .map((item) => item.version),
  );
  // A restricted file was never trained on, so no version has to go.
  const trainedOn = (item: { customer_id: string | null; dataset_name: string; dataset_version: number }) =>
    file.used_for_training &&
    item.customer_id === file.customer_id &&
    item.dataset_name === dataset.name &&
    versions.has(item.dataset_version);
  return {
    dataset,
    models: store.models.filter((item) => !item.shared && !item.blocked_reason && trainedOn(item)),
    jobs: store.jobs.filter((item) => !item.stopped && !item.model_version_id && trainedOn(item)),
    examples: store.examples.filter(
      (item) => item.dataset_id === dataset.id && item.source_file === file.file_name,
    ),
  };
}

function deleteFile(id: string, user: User) {
  const file = ownedFile(id, user);
  const { dataset, models, jobs, examples } = affected(file);

  for (const model of models) {
    Object.assign(model, {
      status: "retired",
      is_default: false,
      blocked_reason: `${file.file_name} was deleted. This version learned from it, so it cannot be published again.`,
    });
    logActivity(user, "Retired a version", model.name, `Trained on ${file.file_name}, which was deleted`);
  }
  for (const job of jobs) job.stopped = { status: "cancelled", at_ms: Date.now(), fraction: 0 };

  const history = store.versions.filter((item) => item.dataset_id === dataset.id);
  const latest = history.reduce((a, b) => (a.version > b.version ? a : b));
  // Older versions forget the file too, and the newest state gets its own version number.
  for (const version of history) {
    version.file_ids = version.file_ids.filter((item) => item !== file.id);
    version.warnings = version.warnings.filter((item) => item.file_name !== file.file_name);
  }
  store.versions.push({
    ...latest,
    id: newId("dv"),
    version: latest.version + 1,
    created_at: new Date().toISOString(),
    created_by: user.name,
    ready_at: 0,
  });

  // Old answers may quote the file, so their text and quotes go as well.
  for (const message of store.messages) {
    if (!message.sources?.some((source) => source.file_id === file.id)) continue;
    Object.assign(message, {
      content: "This answer used a file that has since been deleted.",
      sources: [],
      helper_calls: [],
      status: "not_found",
    });
    for (const item of store.feedback) if (item.message_id === message.id) item.answer = message.content;
  }

  const gone = new Set(examples);
  store.examples = store.examples.filter((item) => !gone.has(item));
  store.passages = store.passages.filter((item) => item.file_id !== file.id);
  store.files = store.files.filter((item) => item.id !== file.id);
  logActivity(user, "Deleted a file", file.file_name, dataset.name);
}

export const fileRoutes: Route[] = [
  {
    method: "GET",
    path: "/files/:id/delete-impact",
    handler: ({ params, user }): DeleteImpact => {
      const file = ownedFile(params.id, user);
      const { models, jobs, examples } = affected(file);
      return {
        file_name: file.file_name,
        examples: examples.length,
        model_versions: models.map(({ id, name, is_default }) => ({ id, name, is_default })),
        running_jobs: jobs.map((job) => job.name),
      };
    },
  },
  { method: "DELETE", path: "/files/:id", handler: ({ params, user }) => deleteFile(params.id, user) },
  {
    method: "GET",
    path: "/files/:id/content",
    handler: ({ params, query, user }): FilePage => {
      const { file, passages } = openFile(params.id, user);
      const page = Math.min(Math.max(Number(query.get("page")) || 1, 1), file.page_count);
      const onPage = passages.filter((item) => item.page === page);
      return {
        file: toPublicFile(file),
        page,
        sheet: onPage[0]?.sheet ?? null,
        blocks: onPage.map(({ section, row, text }) => ({ section, row, text })),
      };
    },
  },
  {
    // The backend will return the document itself. The demo opens the text view.
    method: "GET",
    path: "/files/:id/view",
    handler: ({ params, query, request, user }) => {
      openFile(params.id, user);
      const url = new URL(`/files/${encodeURIComponent(params.id)}`, request.url);
      url.search = query.toString();
      return NextResponse.redirect(url);
    },
  },
];
