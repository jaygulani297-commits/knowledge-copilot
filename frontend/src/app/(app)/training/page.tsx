import type { Metadata } from "next";
import { AdminOnly } from "@/features/auth/session";
import { TrainingScreen } from "@/features/training/components/training-screen";

export const metadata: Metadata = { title: "Training" };

export default function Route() {
  return (
    <AdminOnly>
      <TrainingScreen />
    </AdminOnly>
  );
}
