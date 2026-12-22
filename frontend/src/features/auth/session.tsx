"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { Empty, ErrorNote, Loading } from "@/components/ui/states";
import { ApiError } from "@/lib/http";
import { canManageModels, isPlatformAdmin } from "@/lib/permissions";
import type { User } from "@/types/api";
import { useCurrentUser } from "./api";

const SessionContext = createContext<User | null>(null);

export function useUser() {
  const user = useContext(SessionContext);
  if (!user) throw new Error("useUser must be used inside SessionGate");
  return user;
}

/** Shows the app only to a signed-in user. The API still checks every request. */
export function SessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: user, error, refetch } = useCurrentUser();
  const signedOut = error instanceof ApiError && error.status === 401;

  useEffect(() => {
    if (signedOut) router.replace("/login");
  }, [signedOut, router]);

  if (user) return <SessionContext value={user}>{children}</SessionContext>;
  if (error && !signedOut) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorNote error={error} onRetry={() => refetch()} />
      </div>
    );
  }
  return <Loading />;
}

export function AdminOnly({ platform = false, children }: { platform?: boolean; children: ReactNode }) {
  const user = useUser();
  if (platform ? isPlatformAdmin(user) : canManageModels(user)) return children;
  return <Empty title="This page is for admins">Ask your ESG admin if you need access.</Empty>;
}
