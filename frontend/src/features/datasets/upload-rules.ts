import type { FileKind } from "@/types/api";

export const UPLOAD_KINDS: FileKind[] = ["pdf", "docx", "xlsx", "csv", "md", "txt", "jsonl"];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Returns a message for the user, or null when the file can be uploaded. */
export function checkUpload(file: { name: string; size: number }) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!UPLOAD_KINDS.some((kind) => kind === extension)) {
    return `${file.name} is not a supported type. Use PDF, DOCX, XLSX, CSV, MD, TXT or JSONL.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  if (file.size > MAX_UPLOAD_BYTES) return `${file.name} is larger than 25 MB.`;
  return null;
}
