"use client";

import { ArrowUp, Square } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const MAX_LENGTH = 1000;

export function Composer({
  busy,
  onSend,
  onStop,
}: {
  busy: boolean;
  onSend: (question: string) => void;
  onStop: () => void;
}) {
  const [value, setValue] = useState("");
  const question = value.trim();

  const send = () => {
    if (!question || busy) return;
    onSend(question);
    setValue("");
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="flex items-end gap-2 rounded-lg border border-line-strong bg-surface p-2 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20"
    >
      <textarea
        aria-label="Your question"
        placeholder="Ask about ESG rules or your documents"
        rows={1}
        maxLength={MAX_LENGTH}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          // isComposing: Enter also confirms a word in Hindi and other input methods.
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            send();
          }
        }}
        className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 outline-none"
      />
      {value.length > MAX_LENGTH * 0.8 && (
        <span className="pb-2.5 text-xs text-ink-soft tabular-nums">
          {value.length}/{MAX_LENGTH}
        </span>
      )}
      {busy ? (
        <Button variant="secondary" onClick={onStop}>
          <Square /> Stop
        </Button>
      ) : (
        <Button type="submit" aria-label="Send" disabled={!question} className="w-10 px-0">
          <ArrowUp />
        </Button>
      )}
    </form>
  );
}
