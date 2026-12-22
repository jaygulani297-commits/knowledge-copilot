"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { useConversations } from "../api";

/** The user's own conversations, newest first. Shown in the main sidebar. */
export function ConversationList({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const { data, error } = useConversations();
  return (
    <section aria-labelledby="conversations-title">
      <h2 id="conversations-title" className="mb-1 px-3 text-xs text-ink-soft">
        Conversations
      </h2>
      {error && !data && <p className="px-3 py-1 text-sm text-bad">Could not load your conversations.</p>}
      {data?.length === 0 && (
        <p className="px-3 py-1 text-sm text-ink-soft">Your conversations will be listed here.</p>
      )}
      <ul className="space-y-0.5">
        {data?.map((item) => {
          const active = pathname === `/chat/${item.id}`;
          return (
            <li key={item.id}>
              <Link
                href={`/chat/${item.id}`}
                title={item.title}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block truncate rounded-md px-3 py-1.5 text-sm",
                  active
                    ? "bg-brand-tint font-medium text-brand-deep"
                    : "text-ink-soft hover:bg-ink/5 hover:text-ink",
                )}
              >
                {item.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
