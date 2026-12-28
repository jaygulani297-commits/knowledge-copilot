"use client";

import { ChevronRight } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { ErrorNote, QueryView } from "@/components/ui/states";
import { ApiError } from "@/lib/http";
import type { User } from "@/types/api";
import { useDemoUsers, useSignIn } from "../api";
import { PasswordForm } from "./password-form";

function accessLabel(user: User) {
  if (user.role === "platform_admin") return "Platform admin";
  if (user.role === "customer_admin") return "Admin";
  if (user.access_groups.includes("finance")) return "Finance access";
  return "Staff";
}

export function LoginScreen() {
  const router = useRouter();
  const users = useDemoUsers();
  const signIn = useSignIn();
  const passwordsOnly = users.error instanceof ApiError && users.error.status === 404;

  return (
    <main className="grid min-h-dvh grid-cols-1 lg:grid-cols-[1.1fr_1fr]">
      <section className="flex flex-col justify-center bg-brand-deep px-6 py-12 text-white sm:px-14">
        <Image src="/logo-white.svg" alt="Knowledge Copilot" width={3055} height={436} priority className="h-8 w-auto self-start" />
        <h1 className="mt-8 max-w-md text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
          ESG answers you can check at the source
        </h1>
        <figure className="mt-10 max-w-lg rounded-md bg-white p-5 text-ink">
          <figcaption className="mb-2 text-sm text-ink-soft">
            Emission_Factor_Selection_Policy.pdf, page 3
          </figcaption>
          <blockquote className="leading-relaxed">
            New factors apply from 1 April, the first month of the next financial year.{" "}
            <mark className="bg-mark px-0.5">
              Past data is not recalculated unless the old factor was wrong by more than 5%.
            </mark>
          </blockquote>
        </figure>
      </section>

      <section className="flex flex-col justify-center px-6 py-12 sm:px-14">
        <div className="w-full max-w-md">
          {passwordsOnly ? (
            <>
              <h2 className="mb-6 text-xl font-semibold">Sign in</h2>
              <PasswordForm />
            </>
          ) : (
          <>
          <h2 className="text-xl font-semibold">Choose a demo account</h2>
          <p className="mt-1 mb-6 text-ink-soft">
            Each account sees different files and screens. No password is needed.
          </p>
          <QueryView query={users}>
            {(list) => (
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {list.map((user) => (
                  <li key={user.id}>
                    <button
                      type="button"
                      disabled={signIn.isPending}
                      onClick={() =>
                        signIn.mutate(user.id, { onSuccess: () => router.replace("/chat") })
                      }
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-brand-tint/60 focus-visible:-outline-offset-2 disabled:opacity-60"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 font-medium">
                          {user.name} <Badge>{accessLabel(user)}</Badge>
                        </span>
                        <span className="block truncate text-sm text-ink-soft">
                          {user.role === "platform_admin"
                            ? "Runs the platform for all customers"
                            : `${user.title}, ${user.customer_name}`}
                        </span>
                      </span>
                      <ChevronRight className="size-4 text-ink-soft" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
          {signIn.error && (
            <div className="mt-4">
              <ErrorNote error={signIn.error} />
            </div>
          )}
          </>
          )}
        </div>
      </section>
    </main>
  );
}
