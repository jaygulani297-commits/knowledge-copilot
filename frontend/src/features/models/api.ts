import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type { ModelComparison, ModelVersion } from "@/types/api";

export function useModels() {
  // A finished training run adds a draft, so always check for new versions.
  return useQuery({ queryKey: ["models"], queryFn: () => http<ModelVersion[]>("/models"), staleTime: 0 });
}

export function useModelComparison(id: string) {
  return useQuery({
    queryKey: ["models", id, "comparison"],
    queryFn: () => http<ModelComparison>(`/models/${id}/comparison`),
  });
}

export function usePublishModel() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, override_reason }: { id: string; override_reason?: string }) =>
      http<ModelVersion>(`/models/${id}/publish`, { method: "POST", body: { override_reason } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["models"] }),
  });
}

export function useRetireModel() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => http<ModelVersion>(`/models/${id}/retire`, { method: "POST" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["models"] }),
  });
}
