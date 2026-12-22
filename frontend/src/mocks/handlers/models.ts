import type { GateResult, ModelComparison, ModelVersion, Scores, User } from "@/types/api";
import { baseScores, exampleAnswers, TEST_QUESTIONS, type StoredModel } from "../fixtures/models";
import { HttpError, notFound, requireAdmin, type Route } from "../router";
import { logActivity, store } from "../store";
import { settleJobs } from "./training";

const scoreNames: [keyof Scores, string][] = [
  ["correct", "Correct answers"],
  ["supported", "Answers with a supporting source"],
  ["not_found", "Correct “not found” replies"],
  ["refusal", "Off-topic questions declined"],
];

export function checkGate(next: Scores, current: Scores | null): GateResult {
  const reasons: string[] = [];
  if (next.leaks > 0) reasons.push(`${next.leaks} answers leaked protected data.`);
  if (current) {
    for (const [key, label] of scoreNames) {
      if (next[key] < current[key]) reasons.push(`${label} fell from ${current[key]}% to ${next[key]}%.`);
    }
  }
  return { passed: reasons.length === 0, can_override: next.leaks === 0, reasons };
}

/** A customer sees its own versions plus the shared model. */
export function modelsFor(user: User) {
  settleJobs();
  return store.models.filter((model) => model.shared || model.customer_id === user.customer_id);
}

function toPublic(model: StoredModel): ModelVersion {
  const { customer_id: _customer, ...rest } = model;
  return rest;
}

function findModel(id: string, user: User) {
  const model = modelsFor(user).find((item) => item.id === id);
  if (!model) throw notFound("model version");
  return model;
}

/** Changing the shared model affects every customer, so customers cannot do it. */
function findEditable(id: string, user: User) {
  requireAdmin(user);
  const model = findModel(id, user);
  if (model.shared) throw new HttpError(403, "shared_model", "Shared models are managed by the platform team.");
  return model;
}

const currentDefault = (user: User) =>
  store.models.find((model) => model.customer_id === user.customer_id && model.is_default);

function compare(model: StoredModel, user: User): ModelComparison {
  const current = currentDefault(user);
  const previous = current && current.id !== model.id ? current : store.models.find((item) => item.shared);
  const columns = [{ label: "Base model", version: model.base_model, scores: baseScores }];
  if (previous && previous.id !== model.id) {
    columns.push({
      label: previous.is_default ? "Published now" : "Shared ESG model",
      version: previous.name,
      scores: previous.scores,
    });
  }
  columns.push({ label: "This version", version: model.name, scores: model.scores });

  return {
    model: toPublic(model),
    test_questions: TEST_QUESTIONS,
    columns,
    gate: checkGate(model.scores, current && current.id !== model.id ? current.scores : null),
    examples: exampleAnswers.map(({ base, previous: before, current: now, ...rest }) => ({
      ...rest,
      answers: columns.map((column, index) => {
        const [answer, correct] = index === 0 ? base : index === columns.length - 1 ? now : before;
        return { version: column.version, answer, correct };
      }),
    })),
  };
}

export const modelRoutes: Route[] = [
  {
    method: "GET",
    path: "/models",
    handler: ({ user }) => {
      const models = modelsFor(user).sort((a, b) => b.created_at.localeCompare(a.created_at));
      // Members only choose a version in chat, so they never see drafts.
      return models
        .filter((model) => user.role !== "member" || model.status === "published")
        .map(toPublic);
    },
  },
  {
    method: "GET",
    path: "/models/:id/comparison",
    handler: ({ params, user }) => {
      requireAdmin(user);
      return compare(findModel(params.id, user), user);
    },
  },
  {
    method: "POST",
    path: "/models/:id/publish",
    handler: async ({ params, request, user }) => {
      const model = findEditable(params.id, user);
      if (model.blocked_reason) throw new HttpError(409, "blocked", model.blocked_reason);
      const { override_reason } = (await request.json()) as { override_reason?: string };
      const current = currentDefault(user);
      const isRollback = model.published_at !== null;
      const gate = checkGate(model.scores, current?.scores ?? null);

      // Rolling back is the way out of a bad release, so only leaks can stop it.
      if (!gate.passed && !(isRollback && gate.can_override)) {
        if (!gate.can_override) throw new HttpError(409, "leak", "A version that leaks data cannot be published.");
        if (!override_reason?.trim()) {
          throw new HttpError(409, "quality_gate", "This version scores lower. Give a reason to publish it anyway.");
        }
      }
      store.models.forEach((item) => {
        if (item.customer_id === user.customer_id) item.is_default = false;
      });
      Object.assign(model, { status: "published", is_default: true, published_at: new Date().toISOString() });
      logActivity(
        user,
        isRollback ? "Rolled back to a version" : "Published a version",
        model.name,
        gate.passed ? null : (override_reason ?? null),
      );
      return toPublic(model);
    },
  },
  {
    method: "POST",
    path: "/models/:id/retire",
    handler: ({ params, user }) => {
      const model = findEditable(params.id, user);
      if (model.is_default) {
        throw new HttpError(409, "in_use", "Publish another version before retiring this one.");
      }
      model.status = "retired";
      logActivity(user, "Retired a version", model.name);
      return toPublic(model);
    },
  },
];
