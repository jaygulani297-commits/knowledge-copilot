"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { ErrorNote } from "@/components/ui/states";
import { useChangePassword } from "../api";

export function ChangePasswordScreen() {
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate({ current, next }, { onSuccess: () => { setCurrent(""); setNext(""); } });
  };

  return (
    <Page title="Change password">
      <form onSubmit={submit} className="max-w-sm space-y-4">
        <Field label="Current password">
          {(props) => (
            <Input {...props} type="password" autoComplete="current-password" required value={current}
              onChange={(event) => setCurrent(event.target.value)} />
          )}
        </Field>
        <Field label="New password" hint="At least 12 characters. Other devices are signed out.">
          {(props) => (
            <Input {...props} type="password" autoComplete="new-password" required minLength={12} value={next}
              onChange={(event) => setNext(event.target.value)} />
          )}
        </Field>
        {change.error && <ErrorNote error={change.error} />}
        {change.isSuccess && <p role="status" className="text-sm text-good">Your password was changed.</p>}
        <Button type="submit" disabled={change.isPending}>Change password</Button>
      </form>
    </Page>
  );
}
