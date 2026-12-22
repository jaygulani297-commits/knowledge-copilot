import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type {
  AccessGroup,
  Dataset,
  DatasetVersion,
  DeleteImpact,
  ExamplePage,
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

export function useExamples(datasetId: string, search: string, status: ExampleStatus | "all") {
  return useInfiniteQuery({
    queryKey: [...datasetKey(datasetId), "examples", search, status],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (status !== "all") params.set("status", status);
      if (pageParam) params.set("cursor", pageParam);
      return http<ExamplePage>(`/datasets/${datasetId}/examples?${params}`);
    },
    initialPageParam: "",
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    // Keeps the list on screen while the next search loads.
    placeholderData: (previous) => previous,
  });
}

export function useDeleteImpact(fileId: string) {
  return useQuery({
    queryKey: ["delete-impact", fileId],
    queryFn: () => http<DeleteImpact>(`/files/${encodeURIComponent(fileId)}/delete-impact`),
    staleTime: 0,
  });
}

export function useDeleteFile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => http<void>(`/files/${encodeURIComponent(fileId)}`, { method: "DELETE" }),
    // Versions, examples, training runs, models and old answers can all change.
    // The deleted file's own queries are left alone, as asking again would only fail.
    onSuccess: (_, fileId) =>
      client.invalidateQueries({
        predicate: ({ queryKey }) => !(["file", "delete-impact"].includes(String(queryKey[0])) && queryKey[1] === fileId),
      }),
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
