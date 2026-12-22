import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { FeedbackScreen } from "@/features/admin/components/feedback-screen";

export const metadata: Metadata = { title: "Feedback" };

export default function Route() {
  return (
    <AdminOnly>
      <FeedbackScreen />
    </AdminOnly>
  );
}
