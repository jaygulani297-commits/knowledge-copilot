import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { AnswerScreen } from "@/features/admin/components/answer-screen";

export const metadata: Metadata = { title: "Answer details" };

export default async function Route({ params }: PageProps<"/answers/[id]">) {
  const { id } = await params;
  return (
    <AdminOnly>
      <AnswerScreen messageId={id} />
    </AdminOnly>
  );
}
