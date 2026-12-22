"use client";

import { Calculator, FileText, ScanSearch } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { useUser } from "@/features/auth/session";
import { formatLocation } from "@/lib/format";
import { canManageModels } from "@/lib/permissions";
import type { AnswerSource, AnswerStatus, HelperCall, Message } from "@/types/api";
import { AnswerText } from "./answer-text";
import { Feedback } from "./feedback";

export const answerStatus: Record<AnswerStatus, { label: string; tone: Tone }> = {
  answered: { label: "Sources checked", tone: "good" },
  partial: { label: "Closest match only", tone: "warn" },
  not_found: { label: "Not found", tone: "neutral" },
  needs_clarification: { label: "Needs more detail", tone: "warn" },
  declined: { label: "Outside scope", tone: "neutral" },
};

export function UserMessage({ children }: { children: string }) {
  return (
    <div className="ml-auto w-fit max-w-[85%] rounded-lg bg-brand-tint px-4 py-2.5 whitespace-pre-wrap">
      {children}
    </div>
  );
}

function CalculationCard({ call }: { call: HelperCall }) {
  return (
    <div className="rounded-md border border-line bg-canvas/60 px-4 py-3 text-sm">
      <p className="mb-2 flex items-center gap-2 font-medium">
        <Calculator className="size-4 text-brand" /> Calculated in code
      </p>
      <dl className="space-y-1 tabular-nums">
        {call.inputs.map((input) => (
          <div key={input.label} className="flex justify-between gap-4">
            <dt className="text-ink-soft">{input.label}</dt>
            <dd>
              {input.value}{" "}
              <span className="text-ink-soft">
                {input.source_id ? `(source ${input.source_id})` : "(your question)"}
              </span>
            </dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-line pt-1 font-semibold">
          <dt>Result</dt>
          <dd>{call.result}</dd>
        </div>
      </dl>
    </div>
  );
}

export function AssistantMessage({
  message,
  activeSource,
  onOpenSource,
}: {
  message: Message;
  activeSource: AnswerSource | null;
  onOpenSource: (source: AnswerSource) => void;
}) {
  const user = useUser();
  const status = message.status ? answerStatus[message.status] : null;
  return (
    <article className="space-y-3">
      <AnswerText text={message.content} sources={message.sources} onOpenSource={onOpenSource} />
      {message.helper_calls?.map((call, index) => <CalculationCard key={index} call={call} />)}

      {!!message.sources?.length && (
        <ol aria-label="Sources" className="space-y-1.5">
          {message.sources.map((source) => (
            <li key={source.id}>
              <button
                type="button"
                aria-pressed={activeSource === source}
                onClick={() => onOpenSource(source)}
                className="flex w-full items-start gap-3 rounded-md border border-line bg-surface px-3 py-2 text-left text-sm hover:border-line-strong aria-pressed:border-brand aria-pressed:bg-brand-tint/40"
              >
                <span className="mt-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded bg-mark text-xs font-semibold">
                  {source.id}
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 font-medium">
                    <FileText className="size-3.5 text-ink-soft" />
                    <span className="break-all">{source.file}</span>
                    <span className="font-normal text-ink-soft">{formatLocation(source)}</span>
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-ink-soft">“{source.quote}”</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <footer className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
        {message.degraded ? (
          <Badge tone="warn">AI unavailable, showing sources only</Badge>
        ) : (
          status && <Badge tone={status.tone}>{status.label}</Badge>
        )}
        <span>{message.model_version}</span>
        <span className="ml-auto flex items-center gap-1">
          {canManageModels(user) && (
            <ButtonLink variant="ghost" size="sm" href={`/answers/${message.id}`}>
              <ScanSearch /> How it was made
            </ButtonLink>
          )}
          <Feedback message={message} />
        </span>
      </footer>
    </article>
  );
}
