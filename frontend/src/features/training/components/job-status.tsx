import { Badge, type Tone } from "@/components/ui/badge";
import type { JobStatus } from "@/types/api";

const statuses: Record<JobStatus, { label: string; tone: Tone }> = {
  queued: { label: "Waiting for a GPU", tone: "neutral" },
  running: { label: "Training", tone: "brand" },
  evaluating: { label: "Testing", tone: "brand" },
  completed: { label: "Finished", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return <Badge tone={statuses[status].tone}>{statuses[status].label}</Badge>;
}
