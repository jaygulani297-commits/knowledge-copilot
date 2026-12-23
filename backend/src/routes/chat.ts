import { Router, type Request, type Response } from "express";
import type { ChatEvent, Message, ModelVersion, User } from "@contract";
import { answerQuestion, SEARCH_ONLY } from "../chat/answer";
import { asCustomer, newId, type Db } from "../db";
import { HttpError, limited, notFound, param, text, userOf } from "../http";
import { rateLimit } from "../limits";

export const chat = Router();

/** Stands in for the model registry until training and serving exist. */
const searchOnly: ModelVersion = {
  id: "mv_search",
  name: SEARCH_ONLY,
  shared: true,
  is_default: true,
  base_model: "No model yet: quotes sources",
  dataset_name: "None",
  dataset_version: 0,
  job_id: null,
  status: "published",
  scores: { correct: 0, supported: 0, not_found: 0, refusal: 0, leaks: 0 },
  sha256: "none",
  trained_by: "Not trained",
  created_at: "2026-12-22T00:00:00Z",
  published_at: "2026-12-22T00:00:00Z",
  blocked_reason: "This is search without a model. It has not been trained or evaluated.",
};

chat.get("/models", (_request, response) => {
  response.json([searchOnly]);
});

const columns = `id, conversation_id, role, content, created_at, status, model_version, sources,
  helper_calls, request_id, degraded, feedback`;

const toMessage = (row: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(row)
      .filter(([, value]) => value !== null)
      .map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]),
  ) as unknown as Message;

async function findConversation(db: Db, id: string, user: User) {
  const result = await db.query(
    "SELECT id, title, created_at, updated_at FROM conversations WHERE id = $1 AND user_id = $2",
    [id, user.id],
  );
  if (!result.rows[0]) throw notFound("conversation");
  return result.rows[0];
}

chat.get("/conversations", async (_request, response) => {
  const user = userOf(response);
  const result = await asCustomer(user.customer_id, (db) =>
    db.query(
      `SELECT id, title, created_at, updated_at FROM conversations
        WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100`,
      [user.id],
    ),
  );
  response.json(result.rows);
});

chat.post("/conversations", rateLimit(30, 300), async (_request, response) => {
  const user = userOf(response);
  const result = await asCustomer(user.customer_id, (db) =>
    db.query(
      `INSERT INTO conversations (id, customer_id, user_id, title) VALUES ($1,$2,$3,'New conversation')
       RETURNING id, title, created_at, updated_at`,
      [newId("conv"), user.customer_id, user.id],
    ),
  );
  response.json(result.rows[0]);
});

chat.get("/conversations/:id", async (request, response) => {
  const user = userOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      const conversation = await findConversation(db, param(request, "id"), user);
      const messages = await db.query(
        `SELECT * FROM (SELECT seq, ${columns} FROM messages WHERE conversation_id = $1
           ORDER BY seq DESC LIMIT 200) recent ORDER BY seq`,
        [conversation.id],
      );
      return { ...conversation, messages: messages.rows.map(({ seq: _seq, ...row }) => toMessage(row)) };
    }),
  );
});

async function ask(request: Request, response: Response) {
  const user = userOf(response);
  const requestId = response.locals.requestId as string;
  const question = limited(request.body?.content, "question", 1000);
  if (!question) throw new HttpError(400, "empty_question", "Type a question first.");
  const model = text(request.body?.model_version_id);
  if (model && model !== searchOnly.id) {
    throw new HttpError(409, "model_unavailable", "This version is no longer published. Choose another.");
  }

  const started = Date.now();
  // The whole answer is saved before streaming, so stopping the stream never leaves half a record.
  const { userMessage, message } = await asCustomer(user.customer_id, async (db) => {
    const conversation = await findConversation(db, param(request, "id"), user);
    const earlier = await db.query(
      "SELECT content FROM messages WHERE conversation_id = $1 AND role = 'user' ORDER BY seq DESC LIMIT 1",
      [conversation.id],
    );
    const answer = await answerQuestion(db, user, question, earlier.rows[0]?.content ?? "");
    const userRow = await db.query(
      `INSERT INTO messages (id, customer_id, conversation_id, role, content, created_at)
       VALUES ($1,$2,$3,'user',$4,$5) RETURNING ${columns}`,
      [newId("msg"), user.customer_id, conversation.id, question, new Date(started)],
    );
    const trace = {
      question,
      retrieved: answer.retrieved,
      checks: answer.checks,
      timings: [{ step: "Search, calculate and check quotes", ms: Date.now() - started }],
    };
    const answerRow = await db.query(
      `INSERT INTO messages (id, customer_id, conversation_id, role, content, status, model_version,
         sources, helper_calls, request_id, degraded, trace)
       VALUES ($1,$2,$3,'assistant',$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${columns}`,
      [newId("msg"), user.customer_id, conversation.id, answer.content, answer.status, SEARCH_ONLY,
        JSON.stringify(answer.sources), JSON.stringify(answer.helper_calls), requestId, answer.degraded,
        JSON.stringify(trace)],
    );
    await db.query(
      `UPDATE conversations SET updated_at = now(),
         title = CASE WHEN title = 'New conversation' THEN left($2, 80) ELSE title END WHERE id = $1`,
      [conversation.id, question],
    );
    return { userMessage: toMessage(userRow.rows[0]), message: toMessage(answerRow.rows[0]) };
  });

  response.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  const send = (event: ChatEvent) => response.write(`data: ${JSON.stringify(event)}\n\n`);
  send({ type: "stage", stage: "writing" });
  for (const word of message.content.split(/(?<=\s)/)) {
    if (response.destroyed) return;
    send({ type: "token", text: word });
    await new Promise((resolve) => setTimeout(resolve, 12));
  }
  send({ type: "done", user_message: userMessage, message });
  response.end();
}

chat.post("/conversations/:id/messages", rateLimit(20, 200), ask);

chat.post("/messages/:id/feedback", async (request, response) => {
  const user = userOf(response);
  const rating = text(request.body?.rating);
  const reason = limited(request.body?.reason, "reason", 500);
  if (rating !== "up" && rating !== "down") throw new HttpError(400, "rating", "Choose thumbs up or down.");
  response.json(
    await asCustomer(user.customer_id, async (db) => {
      // Only the person who asked can rate an answer.
      const result = await db.query(
        `UPDATE messages m SET feedback = $3 FROM conversations c
          WHERE m.id = $1 AND m.role = 'assistant' AND c.id = m.conversation_id AND c.user_id = $2
          RETURNING ${columns.split(",").map((name) => `m.${name.trim()}`).join(", ")}, m.trace->>'question' AS question`,
        [param(request, "id"), user.id, JSON.stringify({ rating, reason })],
      );
      if (!result.rows[0]) throw notFound("answer");
      const { question, ...message } = result.rows[0];
      await db.query(
        `INSERT INTO feedback (id, customer_id, message_id, question, answer, rating, reason, user_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (message_id) DO UPDATE SET rating = excluded.rating, reason = excluded.reason`,
        [newId("fb"), user.customer_id, message.id, question ?? "", message.content, rating, reason, user.name],
      );
      return toMessage(message);
    }),
  );
});
