"use client";

import { LoaderCircle, Plus } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { ErrorNote, Loading } from "@/components/ui/states";
import { useUser } from "@/features/auth/session";
import { useModels } from "@/features/models/api";
import type { AnswerSource, AnswerStage, User } from "@/types/api";
import { useConversation } from "../api";
import { useAsk, type PendingAnswer } from "../use-ask";
import { AnswerText } from "./answer-text";
import { Composer } from "./composer";
import { ConversationList } from "./conversation-list";
import { AssistantMessage, UserMessage } from "./message-view";
import { SourcePanel } from "./source-panel";

const stageLabel: Record<AnswerStage, string> = {
  searching: "Searching your documents",
  checking: "Checking the quotes",
  writing: "Writing the answer",
};

function suggestionsFor(user: User) {
  if (user.customer_id !== "org01") return ["How much dyeing process water does Eastfield reuse?"];
  return [
    "By when must monthly ESG data be entered?",
    "What were Pune Plant's Scope 2 emissions in April 2025?",
    "Are all our vendors compliant?",
    "What is the carbon budget for FY2026-27?",
  ];
}

function Welcome({ onAsk }: { onAsk: (question: string) => void }) {
  const user = useUser();
  return (
    <div className="my-auto py-8">
      <h1 className="text-2xl font-semibold tracking-tight">What do you need to know, {user.name}?</h1>
      <p className="mt-1 text-ink-soft">
        Every answer shows the file, the page and the exact words it came from.
      </p>
      {user.role !== "platform_admin" && (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {suggestionsFor(user).map((question) => (
            <li key={question}>
              <button
                type="button"
                onClick={() => onAsk(question)}
                className="w-full px-1 py-3 text-left text-brand-deep hover:bg-brand-tint/50"
              >
                {question}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PendingView({ pending }: { pending: PendingAnswer }) {
  return (
    <>
      <UserMessage>{pending.question}</UserMessage>
      <div className="space-y-2">
        {pending.text && <AnswerText text={pending.text} />}
        <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
          <LoaderCircle className="size-4 animate-spin" /> {stageLabel[pending.stage]}
        </p>
      </div>
    </>
  );
}

/** Lives in the chat layout, so an answer keeps streaming while the address changes to the new conversation. */
export function ChatWorkspace() {
  const router = useRouter();
  const { id } = useParams<{ id?: string }>();
  const conversationId = id ?? null;

  const conversation = useConversation(conversationId);
  const { data: models = [] } = useModels();
  const published = models.filter((model) => model.status === "published");
  const [chosenModel, setChosenModel] = useState("");
  const defaultModel = published.find((model) => model.is_default) ?? published[0];
  const modelId = published.some((model) => model.id === chosenModel) ? chosenModel : defaultModel?.id;

  const [opened, setOpened] = useState<{ conversationId: string | null; source: AnswerSource } | null>(null);
  const source = opened?.conversationId === conversationId ? opened.source : null;

  const openConversation = useCallback((newId: string) => router.replace(`/chat/${newId}`), [router]);
  const { ask, stop, pending, failed } = useAsk(openConversation);
  const send = (question: string) => void ask(question, conversationId, modelId);

  // While a new conversation is being created its id is still null, as is the address.
  const visiblePending = pending?.conversationId === conversationId ? pending : null;
  const visibleFailed = failed?.conversationId === conversationId ? failed : null;
  const messages = conversationId ? (conversation.data?.messages ?? []) : [];
  const isEmpty = messages.length === 0 && !visiblePending && !visibleFailed;

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isEmpty) end.current?.scrollIntoView({ block: "end" });
  }, [isEmpty, messages.length, visiblePending?.text, visibleFailed]);

  return (
    <div className="flex h-full">
      <ConversationList activeId={conversationId} />
      <section className="flex min-w-0 flex-1 flex-col bg-surface">
        <header className="flex h-14 shrink-0 items-center justify-end gap-2 border-b border-line px-4">
          <ButtonLink href="/chat" variant="secondary" size="sm" className="mr-auto md:hidden">
            <Plus /> New
          </ButtonLink>
          <label htmlFor="model" className="hidden text-sm text-ink-soft sm:block">
            Model version
          </label>
          <Select
            id="model"
            aria-label="Model version"
            className="h-9 w-auto max-w-56 text-sm"
            value={modelId ?? ""}
            onChange={(event) => setChosenModel(event.target.value)}
          >
            {published.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
                {model.is_default ? " (in use)" : model.shared ? " (shared)" : ""}
              </option>
            ))}
          </Select>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full max-w-2xl flex-col gap-6 px-4 py-6">
            {conversationId && conversation.isPending && <Loading />}
            {conversationId && conversation.error && !conversation.data && (
              <ErrorNote error={conversation.error} />
            )}
            {isEmpty && !conversation.isLoading && !conversation.error && <Welcome onAsk={send} />}
            {messages.map((message) =>
              message.role === "user" ? (
                <UserMessage key={message.id}>{message.content}</UserMessage>
              ) : (
                <AssistantMessage
                  key={message.id}
                  message={message}
                  activeSource={source}
                  onOpenSource={(item) => setOpened({ conversationId, source: item })}
                />
              ),
            )}
            {visiblePending && <PendingView pending={visiblePending} />}
            {visibleFailed && (
              <>
                <UserMessage>{visibleFailed.question}</UserMessage>
                <div className="space-y-2">
                  <ErrorNote error={visibleFailed.error} />
                  <Button variant="secondary" size="sm" onClick={() => send(visibleFailed.question)}>
                    Ask again
                  </Button>
                </div>
              </>
            )}
            <div ref={end} />
          </div>
        </div>

        <div className="mx-auto w-full max-w-2xl px-4 pb-4">
          <Composer busy={pending !== null} onSend={send} onStop={stop} />
        </div>
      </section>
      {source && <SourcePanel key={source.open_url + source.id} source={source} onClose={() => setOpened(null)} />}
    </div>
  );
}
