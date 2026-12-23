import type { CustomerUsage, UsageReport, User } from "@/types/api";
import { visibleTo } from "../answer-engine";
import { HttpError, notFound, requireAdmin, requirePlatformAdmin, type Route } from "../router";
import { logActivity, newId, store } from "../store";

const DAY_MS = 86_400_000;
/** Sample history, so the chart is not empty on a fresh start. */
const SAMPLE_DAILY = [18, 24, 21, 9, 7, 31, 38, 35, 42, 40, 14, 11, 47];
const SAMPLE_TOTALS = { not_found: 27, p95_ms: 4200, up: 88, down: 12, cost_per_question: 0.0011 };

function usage(user: User): UsageReport {
  const traces = [...store.traces.values()].filter((trace) => trace.customer_id === user.customer_id);
  const answers = traces.map((trace) => ({
    trace,
    message: store.messages.find((item) => item.id === trace.message_id),
  }));
  // Only Northwind has sample history. Other customers start from zero.
  const history = user.customer_id === "org01" ? SAMPLE_DAILY : SAMPLE_DAILY.map(() => 0);
  const today = Date.now();
  const daily = [...history, traces.length].map((questions, index, all) => ({
    date: new Date(today - (all.length - 1 - index) * DAY_MS).toISOString().slice(0, 10),
    questions,
  }));
  const questions = daily.reduce((sum, day) => sum + day.questions, 0);
  const hasHistory = history.some(Boolean);
  const live = store.feedback.filter((item) => item.customer_id === user.customer_id);
  const up = live.filter((item) => item.rating === "up").length + (hasHistory ? SAMPLE_TOTALS.up : 0);
  const rated = live.length + (hasHistory ? SAMPLE_TOTALS.up + SAMPLE_TOTALS.down : 0);
  const missing =
    answers.filter(({ message }) => message?.status === "not_found").length +
    (hasHistory ? SAMPLE_TOTALS.not_found : 0);

  return {
    totals: {
      questions,
      not_found_rate: questions ? (missing / questions) * 100 : 0,
      p95_ms: hasHistory ? SAMPLE_TOTALS.p95_ms : 0,
      helpful_rate: rated ? (up / rated) * 100 : 0,
      ai_cost_usd: questions * SAMPLE_TOTALS.cost_per_question,
      errors: 0,
    },
    daily,
    recent: answers.reverse().slice(0, 10).map(({ trace, message }) => ({
      message_id: trace.message_id,
      question: trace.question,
      status: message?.status ?? "not_found",
      model_version: trace.model_version,
      ms: trace.timings.reduce((sum, item) => sum + item.ms, 0),
      asked_at: trace.asked_at,
    })),
  };
}

/** An admin outside Finance must not read a Finance answer through its feedback. */
function canReadAnswer(messageId: string, user: User) {
  const sources = store.messages.find((item) => item.id === messageId)?.sources ?? [];
  const open = new Set(visibleTo(user, store).files.map((file) => file.id));
  return sources.every((source) => open.has(source.file_id));
}

function customers(): CustomerUsage[] {
  const ids = [...new Set(store.users.filter((u) => u.role !== "platform_admin").map((u) => u.customer_id))];
  return ids.map((id) => {
    const members = store.users.filter((item) => item.customer_id === id);
    return {
      customer_id: id,
      name: members[0].customer_name,
      users: members.length,
      datasets: store.datasets.filter((item) => item.customer_id === id).length,
      models: store.models.filter((item) => item.customer_id === id).length,
      questions: [...store.traces.values()].filter((item) => item.customer_id === id).length,
      training_jobs: store.jobs.filter((item) => item.customer_id === id).length,
    };
  });
}

export const adminRoutes: Route[] = [
  {
    method: "GET",
    path: "/admin/usage",
    handler: ({ user }) => {
      requireAdmin(user);
      return usage(user);
    },
  },
  {
    // Counts only. The platform team cannot read a customer's questions or files.
    method: "GET",
    path: "/admin/customers",
    handler: ({ user }) => {
      requirePlatformAdmin(user);
      return customers();
    },
  },
  {
    method: "GET",
    path: "/admin/platform/training",
    handler: ({ user, store }) => {
      requirePlatformAdmin(user);
      const name = (id: string) => store.users.find((item) => item.customer_id === id)?.customer_name ?? id;
      return {
        runs: store.jobs.map((job) => ({
          id: job.id,
          customer_name: name(job.customer_id),
          model: job.name,
          preset: job.preset,
          status: job.stopped?.status ?? "completed",
          gpu: job.gpu,
          code_version: job.code_version,
          cost_usd: 0,
          started_by: job.created_by,
          created_at: job.created_at,
          minutes: null,
          version_status: store.models.find((model) => model.id === job.model_version_id)?.status ?? null,
          correct: store.models.find((model) => model.id === job.model_version_id)?.scores.correct ?? null,
        })),
        audit: store.activity
          .filter((item) => /training|version/i.test(item.action))
          .map(({ customer_id, detail: _detail, ...entry }) => ({ ...entry, customer_name: name(customer_id) })),
      };
    },
  },
  {
    method: "GET",
    path: "/admin/activity",
    handler: ({ user, store }) => {
      requireAdmin(user);
      return store.activity
        .filter((item) => item.customer_id === user.customer_id)
        .map(({ customer_id: _customer, ...entry }) => entry);
    },
  },
  {
    method: "GET",
    path: "/messages/:id/trace",
    handler: ({ params, user, store }) => {
      requireAdmin(user);
      const trace = store.traces.get(params.id);
      if (!trace || trace.customer_id !== user.customer_id) throw notFound("answer");
      const { customer_id: _customer, ...rest } = trace;
      return rest;
    },
  },
  {
    method: "GET",
    path: "/feedback",
    handler: ({ user, store }) => {
      requireAdmin(user);
      return store.feedback
        .filter((item) => item.customer_id === user.customer_id)
        .map(({ customer_id: _customer, ...item }) =>
          canReadAnswer(item.message_id, user)
            ? item
            : { ...item, reason: "", answer: "Hidden: this answer uses a file you cannot open." },
        );
    },
  },
  {
    method: "POST",
    path: "/feedback/:id/to-example",
    handler: async ({ params, request, user, store }) => {
      requireAdmin(user);
      const item = store.feedback.find((f) => f.id === params.id && f.customer_id === user.customer_id);
      if (!item) throw notFound("feedback");
      if (item.used_for_training) throw new HttpError(409, "already_used", "This feedback is already an example.");
      const { answer } = (await request.json()) as { answer: string };
      if (!answer?.trim()) throw new HttpError(400, "empty_answer", "Write the correct answer first.");
      const dataset = store.datasets.find((d) => d.customer_id === user.customer_id);
      if (!dataset) throw new HttpError(409, "no_dataset", "Create a data set first.");

      const sources = store.messages.find((m) => m.id === item.message_id)?.sources ?? [];
      const [source] = sources;
      const isRestricted = sources.some(
        ({ file_id }) => !store.files.find((f) => f.id === file_id)?.used_for_training,
      );
      if (isRestricted) {
        throw new HttpError(409, "restricted", "This answer uses a restricted file, so it cannot be used for training.");
      }
      store.examples.unshift({
        id: newId("ex"),
        dataset_id: dataset.id,
        question: item.question,
        answer: answer.trim(),
        source_file: source?.file ?? "None",
        location: source ? (source.row ? `Row ${source.row}` : `Page ${source.page}`) : "No source",
        quote: source?.quote ?? "",
        origin: "feedback",
        status: "pending",
        split: "train",
      });
      item.used_for_training = true;
      logActivity(user, "Turned feedback into an example", item.question);
    },
  },
];
