import { useQuery } from "@tanstack/react-query";
import { http } from "@/lib/http";
import type { FilePage } from "@/types/api";

export function useFilePage(fileId: string, page: number) {
  return useQuery({
    queryKey: ["file", fileId, page],
    queryFn: () => http<FilePage>(`/files/${encodeURIComponent(fileId)}/content?page=${page}`),
  });
}
