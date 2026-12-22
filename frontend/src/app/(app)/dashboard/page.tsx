import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { UsageScreen } from "@/features/admin/components/usage-screen";

export const metadata: Metadata = { title: "Usage" };

export default function Route() {
  return (
    <AdminOnly>
      <UsageScreen />
    </AdminOnly>
  );
}
