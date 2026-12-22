import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { ActivityScreen } from "@/features/admin/components/activity-screen";

export const metadata: Metadata = { title: "Activity log" };

export default function Route() {
  return (
    <AdminOnly>
      <ActivityScreen />
    </AdminOnly>
  );
}
