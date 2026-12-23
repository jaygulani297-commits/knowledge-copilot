import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type { ActivityEntry, AnswerTrace, CustomerUsage, FeedbackItem, PlatformTraining, UsageReport } from "@/types/api";

// Chatting and training change these numbers, so every visit asks again.
const fresh = { staleTime: 0 } as const;

export function useUsage() {
  return useQuery({ queryKey: ["usage"], queryFn: () => http<UsageReport>("/admin/usage"), ...fresh });
}

export function useCustomers() {
  return useQuery({ queryKey: ["customers"], queryFn: () => http<CustomerUsage[]>("/admin/customers"), ...fresh });
}

export function usePlatformTraining() {
  return useQuery({
    queryKey: ["platform-training"],
    queryFn: () => http<PlatformTraining>("/admin/platform/training"),
    ...fresh,
  });
}

export function useActivity() {
  return useQuery({ queryKey: ["activity"], queryFn: () => http<ActivityEntry[]>("/admin/activity"), ...fresh });
}

export function useAnswerTrace(messageId: string) {
  return useQuery({
    queryKey: ["trace", messageId],
    queryFn: () => http<AnswerTrace>(`/messages/${messageId}/trace`),
  });
}

export function useFeedbackList() {
  return useQuery({ queryKey: ["feedback"], queryFn: () => http<FeedbackItem[]>("/feedback"), ...fresh });
}

export function useFeedbackToExample() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answer }: { id: string; answer: string }) =>
      http<void>(`/feedback/${id}/to-example`, { method: "POST", body: { answer } }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["feedback"] }),
        client.invalidateQueries({ queryKey: ["datasets"] }),
      ]);
    },
  });
}
