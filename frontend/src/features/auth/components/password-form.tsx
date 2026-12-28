"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ErrorNote } from "@/components/ui/states";
import { usePasswordSignIn } from "../api";

export function PasswordForm() {
  const router = useRouter();
  const signIn = usePasswordSignIn();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    signIn.mutate({ email, password }, { onSuccess: () => router.replace("/chat") });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email">
        {(props) => (
          <Input {...props} type="email" autoComplete="username" required value={email}
            onChange={(event) => setEmail(event.target.value)} />
        )}
      </Field>
      <Field label="Password">
        {(props) => (
          <Input {...props} type="password" autoComplete="current-password" required value={password}
            onChange={(event) => setPassword(event.target.value)} />
        )}
      </Field>
      {signIn.error && <ErrorNote error={signIn.error} />}
      <Button type="submit" disabled={signIn.isPending} className="w-full">
        {signIn.isPending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
