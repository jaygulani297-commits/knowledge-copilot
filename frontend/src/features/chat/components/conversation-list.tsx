"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useConversations } from "../api";

export function ConversationList({ activeId }: { activeId: string | null }) {
  const { data = [] } = useConversations();
  return (
    <aside
      aria-label="Conversations"
      className="hidden w-60 shrink-0 flex-col border-r border-line bg-canvas md:flex"
    >
      <div className="p-3">
        <ButtonLink href="/chat" variant="secondary" className="w-full">
          <Plus /> New conversation
        </ButtonLink>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {data.map((item) => (
          <li key={item.id}>
            <Link
              href={`/chat/${item.id}`}
              title={item.title}
              aria-current={item.id === activeId ? "page" : undefined}
              className={cn(
                "block truncate rounded-md px-3 py-2 text-sm",
                item.id === activeId ? "bg-surface font-medium shadow-xs" : "text-ink-soft hover:bg-ink/5",
              )}
            >
              {item.title}
            </Link>
          </li>
        ))}
        {data.length === 0 && (
          <li className="px-3 py-2 text-sm text-ink-soft">Your conversations will be listed here.</li>
        )}
      </ul>
    </aside>
  );
}
