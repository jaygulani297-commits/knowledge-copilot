import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { CustomersScreen } from "@/features/admin/components/customers-screen";

export const metadata: Metadata = { title: "Customers" };

export default function Route() {
  return (
    <AdminOnly platform>
      <CustomersScreen />
    </AdminOnly>
  );
}
