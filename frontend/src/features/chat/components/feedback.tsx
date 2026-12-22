"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { ErrorNote } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import type { FeedbackRating, Message } from "@/types/api";
import { useSendFeedback } from "../api";

export function Feedback({ message }: { message: Message }) {
  const send = useSendFeedback(message.conversation_id);
  const [rating, setRating] = useState<FeedbackRating | null>(null);
  const [reason, setReason] = useState("");
  const given = message.feedback?.rating;

  const open = (value: FeedbackRating) => {
    send.reset();
    setReason(given === value ? (message.feedback?.reason ?? "") : "");
    setRating(value);
  };

  return (
    <>
      {([
        ["up", ThumbsUp, "Good answer"],
        ["down", ThumbsDown, "Bad answer"],
      ] as const).map(([value, Icon, label]) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={given === value}
          onClick={() => open(value)}
          className={cn(
            "rounded p-1.5 text-ink-soft hover:bg-ink/5 hover:text-ink",
            given === value && "bg-brand-tint text-brand-deep",
          )}
        >
          <Icon className="size-4" />
        </button>
      ))}
      {rating && (
        <Dialog
          title={rating === "up" ? "What was good about it?" : "What was wrong?"}
          onClose={() => setRating(null)}
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              send.mutate({ id: message.id, rating, reason }, { onSuccess: () => setRating(null) });
            }}
          >
            <Field label="Reason" hint="Your admin can turn this into a training example.">
              {(field) => (
                <Textarea
                  {...field}
                  autoFocus
                  rows={3}
                  maxLength={500}
                  required={rating === "down"}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              )}
            </Field>
            {send.error && <ErrorNote error={send.error} />}
            <div className="flex justify-end">
              <Button type="submit" disabled={send.isPending}>
                Send feedback
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
