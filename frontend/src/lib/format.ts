import type { AccessGroup, AnswerSource } from "@/types/api";

const TIME_ZONE = "Asia/Kolkata";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});
const dateTimeFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: TIME_ZONE,
});
const numberFormat = new Intl.NumberFormat("en-IN");

export const formatDate = (iso: string) => dateFormat.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));
export const formatTime = (iso: string) => timeFormat.format(new Date(iso));
export const formatNumber = (value: number) => numberFormat.format(value);
export const formatUsd = (value: number) => `$${value.toFixed(2)}`;
export const shortHash = (sha256: string) => sha256.slice(0, 10);

export function formatMinutes(minutes: number) {
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

export function formatLocation(
  source: Pick<AnswerSource, "page" | "sheet" | "row">,
) {
  if (source.sheet) return `${source.sheet}, row ${source.row}`;
  if (source.row) return `Row ${source.row}`;
  return `Page ${source.page}`;
}

export const accessGroupLabel: Record<AccessGroup, string> = {
  all_staff: "All staff",
  finance: "Finance only",
  operations: "Operations",
};
