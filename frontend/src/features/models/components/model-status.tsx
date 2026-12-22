import { Badge } from "@/components/ui/badge";
import type { ModelVersion } from "@/types/api";

export function ModelStatusBadge({ model }: { model: ModelVersion }) {
  if (model.is_default) return <Badge tone="good">In use</Badge>;
  if (model.shared) return <Badge tone="brand">Shared</Badge>;
  if (model.status === "draft") return <Badge tone="warn">Draft</Badge>;
  if (model.status === "retired") return <Badge>Retired</Badge>;
  return <Badge tone="brand">Published</Badge>;
}
