import { Router } from "express";
import type { AnswerTrace, CustomerUsage, FeedbackItem, PlatformTraining, UsageReport, User } from "@contract";
import { asCustomer, logActivity, newId, owner, type Db } from "../db";
import { USD_PER_GPU_HOUR } from "../training/common";
import { adminOf, HttpError, limited, notFound, param, userOf } from "../http";

export const admin = Router();

admin.get("/admin/usage", async (_request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db): Promise<UsageReport> => {
      const since = "created_at > now() - interval '14 days' AND role = 'assistant'";
      const totals = await db.query(
        `SELECT count(*)::int AS questions,
           coalesce(100.0 * count(*) FILTER (WHERE status = 'not_found') / nullif(count(*), 0), 0)::float AS not_found_rate,
           coalesce(sum((trace->'timings'->0->>'ms')::int) FILTER (WHERE model_version <> 'search-only'), 0)::float AS model_ms,
           coalesce(percentile_cont(0.95) WITHIN GROUP (ORDER BY (trace->'timings'->0->>'ms')::int), 0)::float AS p95_ms
         FROM messages WHERE ${since}`,
      );
      const rated = await db.query(
        `SELECT coalesce(100.0 * count(*) FILTER (WHERE rating = 'up') / nullif(count(*), 0), 0)::float AS helpful
           FROM feedback WHERE created_at > now() - interval '14 days'`,
      );
      const failed = await db.query("SELECT count(*)::int AS n FROM jobs WHERE status = 'dead'");
      const daily = await db.query(
        `SELECT to_char(day, 'YYYY-MM-DD') AS date, count(m.id)::int AS questions
           FROM generate_series(current_date - 13, current_date, '1 day') day
           LEFT JOIN messages m ON m.created_at::date = day::date AND m.role = 'assistant'
          GROUP BY day ORDER BY day`,
      );
      const recent = await db.query(
        `SELECT id AS message_id, coalesce(trace->>'question', '') AS question, status, model_version,
           coalesce((trace->'timings'->0->>'ms')::int, 0) AS ms, created_at AS asked_at
         FROM messages WHERE role = 'assistant' ORDER BY seq DESC LIMIT 10`,
      );
      return {
        totals: {
          questions: totals.rows[0].questions,
          not_found_rate: totals.rows[0].not_found_rate,
          p95_ms: totals.rows[0].p95_ms,
          helpful_rate: rated.rows[0].helpful,
          // Nothing is paid per call. This is what the model's time would cost on a rented GPU.
          ai_cost_usd: (totals.rows[0].model_ms / 3_600_000) * USD_PER_GPU_HOUR,
          errors: failed.rows[0].n,
        },
        daily: daily.rows,
        recent: recent.rows,
      };
    }),
  );
});

/** Counts only. The platform team cannot read a customer's questions or files. */
admin.get("/admin/customers", async (_request, response) => {
  if (userOf(response).role !== "platform_admin") {
    throw new HttpError(403, "forbidden", "Only the platform team can see this.");
  }
  const result = await owner.query<CustomerUsage>(
    `SELECT c.id AS customer_id, c.name,
       (SELECT count(*)::int FROM users WHERE customer_id = c.id) AS users,
       (SELECT count(*)::int FROM datasets WHERE customer_id = c.id) AS datasets,
       (SELECT count(*)::int FROM model_versions WHERE customer_id = c.id) AS models,
       (SELECT count(*)::int FROM messages WHERE customer_id = c.id AND role = 'assistant') AS questions,
       (SELECT count(*)::int FROM training_jobs WHERE customer_id = c.id) AS training_jobs
     FROM customers c WHERE c.id NOT IN ('platform', 'shared') ORDER BY c.id`,
  );
  response.json(result.rows);
});

/** The training audit across organisations: no data set names, files, questions or reasons. */
admin.get("/admin/platform/training", async (_request, response) => {
  if (userOf(response).role !== "platform_admin") {
    throw new HttpError(403, "forbidden", "Only the platform team can see this.");
  }
  const runs = await owner.query(
    `SELECT j.id, c.name AS customer_name, j.name AS model, j.preset, j.status, j.gpu, j.code_version, j.cost_usd,
       j.created_by AS started_by, j.created_at,
       round(extract(epoch FROM j.finished_at - j.started_at) / 60)::int AS minutes,
       m.status AS version_status, (m.scores->>'correct')::int AS correct
     FROM training_jobs j JOIN customers c ON c.id = j.customer_id
     LEFT JOIN model_versions m ON m.id = j.model_version_id
     ORDER BY j.created_at DESC LIMIT 100`,
  );
  const audit = await owner.query(
    `SELECT a.id, a.at, c.name AS customer_name, a.actor, a.action, a.target
       FROM activity a JOIN customers c ON c.id = a.customer_id
      WHERE a.action IN ('Started training', 'Cancelled training', 'Resumed training',
        'Published a version', 'Rolled back to a version', 'Retired a version')
      ORDER BY a.seq DESC LIMIT 100`,
  );
  const report: PlatformTraining = { runs: runs.rows, audit: audit.rows };
  response.json(report);
});

admin.get("/admin/activity", async (_request, response) => {
  const user = adminOf(response);
  const result = await asCustomer(user.customer_id, (db) =>
    db.query("SELECT id, at, actor, action, target, detail FROM activity ORDER BY seq DESC LIMIT 200"),
  );
  response.json(result.rows);
});

/** An admin outside Finance must not read a Finance answer through its trace or feedback. */
async function hiddenAnswers(db: Db, user: User, messageIds: string[]) {
  const result = await db.query<{ id: string }>(
    `SELECT DISTINCT m.id FROM messages m
       CROSS JOIN LATERAL jsonb_array_elements(coalesce(m.sources, '[]')) s
       JOIN source_files f ON f.id = s->>'file_id'
      WHERE m.id = ANY($1) AND NOT (f.access_group = ANY($2))`,
    [messageIds, user.access_groups],
  );
  return new Set(result.rows.map((row) => row.id));
}

admin.get("/messages/:id/trace", async (request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db): Promise<AnswerTrace> => {
      const result = await db.query(
        "SELECT id, request_id, model_version, created_at, trace FROM messages WHERE id = $1 AND trace IS NOT NULL",
        [param(request, "id")],
      );
      const row = result.rows[0];
      if (!row || (await hiddenAnswers(db, user, [row.id])).size) throw notFound("answer");
      return {
        message_id: row.id,
        request_id: row.request_id,
        model_version: row.model_version,
        asked_at: row.created_at.toISOString(),
        ...row.trace,
      };
    }),
  );
});

admin.get("/feedback", async (_request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const result = await db.query<FeedbackItem>(
        `SELECT id, message_id, question, answer, rating, reason, user_name AS user, created_at, used_for_training
           FROM feedback ORDER BY created_at DESC LIMIT 200`,
      );
      const hidden = await hiddenAnswers(db, user, result.rows.map((item) => item.message_id));
      return result.rows.map((item) =>
        hidden.has(item.message_id)
          ? { ...item, reason: "", answer: "Hidden: this answer uses a file you cannot open." }
          : item,
      );
    }),
  );
});

admin.post("/feedback/:id/to-example", async (request, response) => {
  const user = adminOf(response);
  const answer = limited(request.body?.answer, "answer", 4000);
  if (!answer) throw new HttpError(400, "empty_answer", "Write the correct answer first.");
  await asCustomer(user.customer_id, async (db) => {
    const item = (
      await db.query(
        `SELECT f.id, f.question, f.used_for_training, coalesce(m.sources, '[]') AS sources
           FROM feedback f JOIN messages m ON m.id = f.message_id WHERE f.id = $1 FOR UPDATE OF f`,
        [param(request, "id")],
      )
    ).rows[0];
    if (!item) throw notFound("feedback");
    if (item.used_for_training) throw new HttpError(409, "already_used", "This feedback is already an example.");

    const fileIds = item.sources.map((source: { file_id: string }) => source.file_id);
    const restricted = await db.query(
      "SELECT 1 FROM source_files WHERE id = ANY($1) AND NOT used_for_training",
      [fileIds],
    );
    if (restricted.rowCount) {
      throw new HttpError(409, "restricted", "This answer uses a restricted file, so it cannot be used for training.");
    }
    const [source] = item.sources;
    const dataset = await db.query(
      `SELECT coalesce((SELECT dataset_id FROM source_files WHERE id = $1),
         (SELECT id FROM datasets ORDER BY created_at LIMIT 1)) AS id`,
      [source?.file_id ?? null],
    );
    if (!dataset.rows[0].id) throw new HttpError(409, "no_dataset", "Create a data set first.");
    await db.query(
      `INSERT INTO training_examples (id, customer_id, dataset_id, file_id, question, answer, source_file,
         location, quote, origin, status, split)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'feedback','pending','train')`,
      [newId("ex"), user.customer_id, dataset.rows[0].id, source?.file_id ?? null, item.question, answer,
        source?.file ?? "None",
        source ? (source.row ? `Row ${source.row}` : `Page ${source.page}`) : "No source",
        source?.quote ?? ""],
    );
    await db.query("UPDATE feedback SET used_for_training = true WHERE id = $1", [item.id]);
    await logActivity(db, user, "Turned feedback into an example", item.question);
  });
  response.status(204).end();
});
