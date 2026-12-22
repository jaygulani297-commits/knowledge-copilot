"use client";

import { Archive, History, Rocket } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { ErrorNote } from "@/components/ui/states";
import type { ModelComparison } from "@/types/api";
import { usePublishModel, useRetireModel } from "../api";

export function ModelActions({ comparison }: { comparison: ModelComparison }) {
  const { model, gate } = comparison;
  const publish = usePublishModel();
  const retire = useRetireModel();
  const [dialog, setDialog] = useState<"publish" | "retire" | null>(null);
  const [reason, setReason] = useState("");
  if (model.shared || model.is_default || model.blocked_reason) return null;

  const isRollback = model.published_at !== null;
  const needsReason = !gate.passed && !isRollback;
  const close = () => setDialog(null);
  const open = (next: "publish" | "retire") => {
    publish.reset();
    retire.reset();
    setReason("");
    setDialog(next);
  };

  return (
    <>
      {model.status !== "retired" && (
        <Button variant="secondary" onClick={() => open("retire")}>
          <Archive /> Retire
        </Button>
      )}
      <Button disabled={!gate.passed && !gate.can_override} onClick={() => open("publish")}>
        {isRollback ? <History /> : <Rocket />} {isRollback ? "Roll back to this version" : "Publish"}
      </Button>

      {dialog === "publish" && (
        <Dialog title={isRollback ? `Roll back to ${model.name}?` : `Publish ${model.name}?`} onClose={close}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              publish.mutate(
                { id: model.id, override_reason: needsReason ? reason : undefined },
                { onSuccess: close },
              );
            }}
          >
            <p>Everyone in your organisation gets this version in chat right away. You can roll back at any time.</p>
            {!gate.passed && (
              <ul className="list-disc space-y-1 rounded-md bg-warn-tint py-3 pr-4 pl-8 text-sm text-warn">
                {gate.reasons.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {needsReason && (
              <Field label="Why publish it anyway?" hint="Saved in the activity log.">
                {(field) => (
                  <Textarea
                    {...field}
                    required
                    rows={2}
                    maxLength={300}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                )}
              </Field>
            )}
            {publish.error && <ErrorNote error={publish.error} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close}>
                Not now
              </Button>
              <Button type="submit" disabled={publish.isPending || (needsReason && !reason.trim())}>
                {isRollback ? "Roll back" : "Publish version"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {dialog === "retire" && (
        <Dialog title={`Retire ${model.name}?`} onClose={close}>
          <p>It can no longer be chosen in chat. The version and its scores are kept.</p>
          {retire.error && (
            <div className="mt-4">
              <ErrorNote error={retire.error} />
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              Not now
            </Button>
            <Button
              variant="danger"
              disabled={retire.isPending}
              onClick={() => retire.mutate(model.id, { onSuccess: close })}
            >
              Retire version
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
