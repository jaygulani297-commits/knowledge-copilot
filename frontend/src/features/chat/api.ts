import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http, toApiError } from "@/lib/http";
import { readEvents } from "@/lib/sse";
import type { ChatEvent, Conversation, ConversationDetail, FeedbackRating, Message } from "@/types/api";

export const chatKeys = {
  list: ["conversations"] as const,
  detail: (id: string) => ["conversations", id] as const,
};

export function useConversations() {
  return useQuery({ queryKey: chatKeys.list, queryFn: () => http<Conversation[]>("/conversations") });
}

export function useConversation(id: string | null) {
  return useQuery({
    queryKey: chatKeys.detail(id ?? "new"),
    queryFn: () => http<ConversationDetail>(`/conversations/${id}`),
    enabled: id !== null,
  });
}

export const createConversation = () => http<Conversation>("/conversations", { method: "POST" });

export async function* askQuestion(
  conversationId: string,
  body: { content: string; model_version_id?: string },
  signal: AbortSignal,
) {
  const response = await fetch(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) throw await toApiError(response);
  yield* readEvents<ChatEvent>(response.body);
}

export function useSendFeedback(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; rating: FeedbackRating; reason: string }) =>
      http<Message>(`/messages/${id}/feedback`, { method: "POST", body }),
    onSuccess: (message) => {
      client.setQueryData<ConversationDetail>(chatKeys.detail(conversationId), (current) =>
        current && {
          ...current,
          messages: current.messages.map((item) => (item.id === message.id ? message : item)),
        },
      );
    },
  });
}
