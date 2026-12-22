import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { DatasetScreen } from "@/features/datasets/components/dataset-screen";

export const metadata: Metadata = { title: "Data set" };

export default async function Route({ params }: PageProps<"/datasets/[id]">) {
  const { id } = await params;
  return (
    <AdminOnly>
      <DatasetScreen datasetId={id} />
    </AdminOnly>
  );
}
