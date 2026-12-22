import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type {
  CreateTrainingJob,
  JobStatus,
  Preset,
  TrainingEstimate,
  TrainingJob,
  TrainingJobDetail,
} from "@/types/api";

const POLL_MS = 2000;
export const isActive = (status: JobStatus) => ["queued", "running", "evaluating"].includes(status);

export function useTrainingJobs() {
  return useQuery({
    queryKey: ["training-jobs"],
    queryFn: () => http<TrainingJob[]>("/training-jobs"),
    refetchInterval: ({ state }) => (state.data?.some((job) => isActive(job.status)) ? POLL_MS : false),
  });
}

export function useTrainingJob(id: string) {
  return useQuery({
    queryKey: ["training-jobs", id],
    queryFn: () => http<TrainingJobDetail>(`/training-jobs/${id}`),
    refetchInterval: ({ state }) => (state.data && isActive(state.data.status) ? POLL_MS : false),
  });
}

export function useTrainingEstimate(preset: Preset, datasetId: string | undefined, epochs?: number) {
  const params = new URLSearchParams({ preset });
  if (datasetId) params.set("dataset_id", datasetId);
  if (epochs) params.set("epochs", String(epochs));
  return useQuery({
    queryKey: ["training-estimate", params.toString()],
    queryFn: () => http<TrainingEstimate>(`/training-estimate?${params}`),
    enabled: datasetId !== undefined,
    // The quota and example count can change on other screens.
    staleTime: 0,
  });
}

export function useStartTraining() {
  const client = useQueryClient();
  return useMutation({
    // The key makes a double click or a retry return the same job.
    mutationFn: ({ key, ...body }: CreateTrainingJob & { key: string }) =>
      http<TrainingJob>("/training-jobs", { method: "POST", body, headers: { "Idempotency-Key": key } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["training-jobs"] }),
  });
}

export function useTrainingAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: "cancel" | "resume") =>
      http<TrainingJob>(`/training-jobs/${id}/${action}`, { method: "POST" }),
    onSettled: () => client.invalidateQueries({ queryKey: ["training-jobs"] }),
  });
}
