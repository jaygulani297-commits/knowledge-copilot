import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type {
  AccessGroup,
  Dataset,
  DatasetVersion,
  ExampleInput,
  ExampleStatus,
  TrainingExample,
  UploadResult,
} from "@/types/api";

const POLL_MS = 1500;
const datasetKey = (id: string) => ["datasets", id] as const;

export function useDatasets() {
  return useQuery({
    queryKey: ["datasets"],
    queryFn: () => http<Dataset[]>("/datasets"),
    refetchInterval: ({ state }) => (state.data?.some((item) => item.status === "processing") ? POLL_MS : false),
  });
}

export function useDataset(id: string) {
  return useQuery({
    queryKey: datasetKey(id),
    queryFn: () => http<Dataset>(`/datasets/${id}`),
    refetchInterval: ({ state }) => (state.data?.status === "processing" ? POLL_MS : false),
  });
}

export function useDatasetVersions(id: string) {
  return useQuery({
    queryKey: [...datasetKey(id), "versions"],
    queryFn: () => http<DatasetVersion[]>(`/datasets/${id}/versions`),
    refetchInterval: ({ state }) => (state.data?.some((item) => item.status === "processing") ? POLL_MS : false),
  });
}

export function useExamples(datasetId: string) {
  return useQuery({
    queryKey: [...datasetKey(datasetId), "examples"],
    queryFn: () => http<TrainingExample[]>(`/datasets/${datasetId}/examples`),
  });
}

export function useCreateDataset() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; description: string }) =>
      http<Dataset>("/datasets", { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["datasets"] }),
  });
}

export function useUploadFiles(datasetId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ files, access }: { files: File[]; access: AccessGroup }) => {
      const body = new FormData();
      files.forEach((file) => body.append("files", file));
      body.set("access_group", access);
      return http<UploadResult>(`/datasets/${datasetId}/files`, { method: "POST", body });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["datasets"] }),
  });
}

/** Adds an example, or changes the one with the given id. */
export function useSaveExample(datasetId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<ExampleInput> & { id?: string; status?: ExampleStatus }) =>
      id
        ? http<TrainingExample>(`/examples/${id}`, { method: "PATCH", body })
        : http<TrainingExample>(`/datasets/${datasetId}/examples`, { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["datasets"] }),
  });
}
