import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { JobScreen } from "@/features/training/components/job-screen";

export const metadata: Metadata = { title: "Training run" };

export default async function Route({ params }: PageProps<"/training/[id]">) {
  const { id } = await params;
  return (
    <AdminOnly>
      <JobScreen jobId={id} />
    </AdminOnly>
  );
}
