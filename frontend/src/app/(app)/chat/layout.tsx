import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ChatWorkspace } from "@/features/chat/components/chat-workspace";

export const metadata: Metadata = { title: "Chat" };

export default function ChatLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ChatWorkspace />
      {children}
    </>
  );
}
