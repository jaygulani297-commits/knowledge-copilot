import type { ChatEvent, ConversationDetail, FeedbackRating, Message, User } from "@/types/api";
import { answerQuestion } from "../answer-engine";
import { HttpError, notFound, type Route } from "../router";
import { newId, store, type StoredConversation } from "../store";
import { modelsFor } from "./models";

const MAX_QUESTION_LENGTH = 1000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function findConversation(id: string, user: User) {
  const conversation = store.conversations.find(
    (item) => item.id === id && item.user_id === user.id && item.customer_id === user.customer_id,
  );
  if (!conversation) throw notFound("conversation");
  return conversation;
}

const toPublic = ({ id, title, created_at, updated_at }: StoredConversation) => ({
  id,
  title,
  created_at,
  updated_at,
});

const messagesOf = (id: string) => store.messages.filter((item) => item.conversation_id === id);

/** Shared by the feedback and trace routes: a message is only reachable through its owner. */
function findAnswer(id: string, user: User) {
  const message = store.messages.find((item) => item.id === id && item.role === "assistant");
  if (!message) throw notFound("answer");
  findConversation(message.conversation_id, user);
  return message;
}

async function ask(id: string, request: Request, user: User, requestId: string) {
  const conversation = findConversation(id, user);
  const { content, model_version_id } = (await request.json()) as {
    content: string;
    model_version_id?: string;
  };
  const question = content?.trim();
  if (!question) throw new HttpError(400, "empty_question", "Type a question first.");
  if (question.length > MAX_QUESTION_LENGTH) {
    throw new HttpError(400, "question_too_long", `Keep the question under ${MAX_QUESTION_LENGTH} characters.`);
  }
  const published = modelsFor(user).filter((model) => model.status === "published");
  const model = model_version_id
    ? published.find((item) => item.id === model_version_id)
    : (published.find((item) => item.is_default) ?? published.find((item) => item.shared));
  if (!model) throw new HttpError(409, "model_unavailable", "This version is no longer published. Choose another.");

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatEvent) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      const started = Date.now();
      try {
        send({ type: "stage", stage: "searching" });
        const earlier = messagesOf(id)
          .filter((item) => item.role === "user")
          .map((item) => item.content);
        const answer = answerQuestion(question, earlier, user, store);
        await wait(450);
        send({ type: "stage", stage: "checking" });
        await wait(350);
        const checkedAt = Date.now();

        // Quotes are already checked, so nothing on screen has to be taken back.
        send({ type: "stage", stage: "writing" });
        for (const word of answer.content.split(/(?<=\s)/)) {
          if (request.signal.aborted) return;
          send({ type: "token", text: word });
          await wait(22);
        }

        const now = new Date().toISOString();
        const userMessage: Message = {
          id: newId("msg"),
          conversation_id: id,
          role: "user",
          content: question,
          created_at: new Date(started).toISOString(),
        };
        const message: Message = {
          id: newId("msg"),
          conversation_id: id,
          role: "assistant",
          content: answer.content,
          created_at: now,
          status: answer.status,
          model_version: model.name,
          sources: answer.sources,
          helper_calls: answer.helper_calls,
          request_id: requestId,
          feedback: null,
        };
        store.messages.push(userMessage, message);
        if (conversation.title === "New conversation") conversation.title = question.slice(0, 80);
        conversation.updated_at = now;
        store.traces.set(message.id, {
          customer_id: user.customer_id,
          message_id: message.id,
          request_id: requestId,
          question,
          model_version: model.name,
          asked_at: userMessage.created_at,
          retrieved: answer.retrieved,
          checks: answer.checks,
          timings: [
            { step: "Search and check quotes", ms: checkedAt - started },
            { step: "Write the answer", ms: Date.now() - checkedAt },
          ],
        });
        send({ type: "done", user_message: userMessage, message });
      } catch (error) {
        // Enqueuing throws once the reader has gone away; that is not a failure.
        if (!request.signal.aborted) {
          console.error(requestId, error);
          send({ type: "error", message: "The answer stopped before it was finished. Ask again." });
        }
      } finally {
        if (!request.signal.aborted) controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

export const chatRoutes: Route[] = [
  {
    method: "GET",
    path: "/conversations",
    handler: ({ user, store }) =>
      store.conversations
        .filter((item) => item.user_id === user.id)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map(toPublic),
  },
  {
    method: "POST",
    path: "/conversations",
    handler: ({ user, store }) => {
      const now = new Date().toISOString();
      const conversation: StoredConversation = {
        id: newId("conv"),
        customer_id: user.customer_id,
        user_id: user.id,
        title: "New conversation",
        created_at: now,
        updated_at: now,
      };
      store.conversations.push(conversation);
      return toPublic(conversation);
    },
  },
  {
    method: "GET",
    path: "/conversations/:id",
    handler: ({ params, user }): ConversationDetail => ({
      ...toPublic(findConversation(params.id, user)),
      messages: messagesOf(params.id),
    }),
  },
  {
    method: "POST",
    path: "/conversations/:id/messages",
    handler: ({ params, request, user, requestId }) => ask(params.id, request, user, requestId),
  },
  {
    method: "POST",
    path: "/messages/:id/feedback",
    handler: async ({ params, request, user, store }) => {
      const message = findAnswer(params.id, user);
      const { rating, reason = "" } = (await request.json()) as { rating: FeedbackRating; reason?: string };
      if (rating !== "up" && rating !== "down") throw new HttpError(400, "rating", "Choose thumbs up or down.");
      message.feedback = { rating, reason };
      const question = store.traces.get(message.id)?.question ?? "";
      const existing = store.feedback.find((item) => item.message_id === message.id);
      if (existing) Object.assign(existing, { rating, reason });
      else {
        store.feedback.unshift({
          id: newId("fb"),
          customer_id: user.customer_id,
          message_id: message.id,
          question,
          answer: message.content,
          rating,
          reason,
          user: user.name,
          created_at: new Date().toISOString(),
          used_for_training: false,
        });
      }
      return message;
    },
  },
];
