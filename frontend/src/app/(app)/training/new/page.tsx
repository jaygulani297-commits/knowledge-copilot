import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { NewTrainingScreen } from "@/features/training/components/new-training-screen";

export const metadata: Metadata = { title: "Start training" };

export default async function Route({ searchParams }: PageProps<"/training/new">) {
  const { dataset } = await searchParams;
  return (
    <AdminOnly>
      <NewTrainingScreen datasetId={typeof dataset === "string" ? dataset : undefined} />
    </AdminOnly>
  );
}
