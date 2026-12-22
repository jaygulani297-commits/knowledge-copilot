import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { ModelsScreen } from "@/features/models/components/models-screen";

export const metadata: Metadata = { title: "Model versions" };

export default function Route() {
  return (
    <AdminOnly>
      <ModelsScreen />
    </AdminOnly>
  );
}
