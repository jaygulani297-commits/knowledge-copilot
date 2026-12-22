import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { DatasetsScreen } from "@/features/datasets/components/datasets-screen";

export const metadata: Metadata = { title: "Data sets" };

export default function Route() {
  return (
    <AdminOnly>
      <DatasetsScreen />
    </AdminOnly>
  );
}
