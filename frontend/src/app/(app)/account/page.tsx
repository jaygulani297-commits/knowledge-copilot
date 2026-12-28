import type { Metadata } from "next";
import { ChangePasswordScreen } from "@/features/auth/components/change-password-screen";

export const metadata: Metadata = { title: "Change password" };

export default function Route() {
  return <ChangePasswordScreen />;
}
