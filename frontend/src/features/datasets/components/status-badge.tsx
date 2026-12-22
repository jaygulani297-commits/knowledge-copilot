import { Badge, type Tone } from "@/components/ui/badge";
import type { DatasetVersionStatus } from "@/types/api";

const statuses: Record<DatasetVersionStatus, { label: string; tone: Tone }> = {
  processing: { label: "Processing", tone: "brand" },
  ready: { label: "Ready", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
};

export function DatasetStatusBadge({ status }: { status: DatasetVersionStatus }) {
  return <Badge tone={statuses[status].tone}>{statuses[status].label}</Badge>;
}
