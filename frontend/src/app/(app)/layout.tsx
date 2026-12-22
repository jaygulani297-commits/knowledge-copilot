import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { SessionGate } from "@/features/auth/session";

export default function AppLayout({ children }: { children: ReactNode }) {
  // The badge reminds everyone that the numbers on screen are samples.
  const isDemo = !process.env.BACKEND_URL;
  return (
    <SessionGate>
      <AppShell isDemo={isDemo}>{children}</AppShell>
    </SessionGate>
  );
}
