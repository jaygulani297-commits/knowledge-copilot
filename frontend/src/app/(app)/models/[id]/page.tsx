import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { ModelScreen } from "@/features/models/components/model-screen";

export const metadata: Metadata = { title: "Model version" };

export default async function Route({ params }: PageProps<"/models/[id]">) {
  const { id } = await params;
  return (
    <AdminOnly>
      <ModelScreen modelId={id} />
    </AdminOnly>
  );
}
