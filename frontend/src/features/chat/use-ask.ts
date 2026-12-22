import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AnswerStage, ConversationDetail } from "@/types/api";
import { askQuestion, chatKeys, createConversation } from "./api";

export interface PendingAnswer {
  conversationId: string | null;
  question: string;
  stage: AnswerStage;
  text: string;
}

export interface FailedQuestion {
  conversationId: string | null;
  question: string;
  error: Error;
}

/** Sends a question and holds the streamed answer until the finished message arrives. */
export function useAsk(onCreated: (conversationId: string) => void) {
  const client = useQueryClient();
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  const [failed, setFailed] = useState<FailedQuestion | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const ask = useCallback(
    async (question: string, conversationId: string | null, modelId?: string) => {
      if (controller.current) return;
      const current = new AbortController();
      controller.current = current;
      setFailed(null);
      setPending({ conversationId, question, stage: "searching", text: "" });

      let id = conversationId;
      try {
        if (!id) {
          const created = await createConversation();
          id = created.id;
          client.setQueryData<ConversationDetail>(chatKeys.detail(id), { ...created, messages: [] });
          setPending((value) => value && { ...value, conversationId: created.id });
          onCreated(id);
        }
        let finished = false;
        const body = { content: question, model_version_id: modelId };
        for await (const event of askQuestion(id, body, current.signal)) {
          if (event.type === "stage") setPending((value) => value && { ...value, stage: event.stage });
          else if (event.type === "token") {
            setPending((value) => value && { ...value, text: value.text + event.text });
          } else if (event.type === "error") throw new Error(event.message);
          else {
            finished = true;
            client.setQueryData<ConversationDetail>(chatKeys.detail(id), (detail) =>
              detail && {
                ...detail,
                messages: [...detail.messages, event.user_message, event.message],
              },
            );
          }
        }
        if (!finished) throw new Error("The connection closed before the answer was finished. Ask again.");
      } catch (error) {
        const stopped = current.signal.aborted;
        setFailed({
          conversationId: id,
          question,
          error: stopped ? new Error("You stopped this answer.") : (error as Error),
        });
      } finally {
        controller.current = null;
        setPending(null);
        void client.invalidateQueries({ queryKey: chatKeys.list, exact: true });
      }
    },
    [client, onCreated],
  );

  const stop = useCallback(() => controller.current?.abort(), []);
  return { ask, stop, pending, failed };
}
