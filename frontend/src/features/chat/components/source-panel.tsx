"use client";

import { ExternalLink, X } from "lucide-react";
import { QueryView } from "@/components/ui/states";
import { useFilePage } from "@/features/files/api";
import { PageText } from "@/features/files/components/page-text";
import { formatLocation, shortHash } from "@/lib/format";
import type { AnswerSource } from "@/types/api";

/** Reads the page number from the link, because a cited row has no page of its own. */
function pageOf(source: AnswerSource) {
  return Number(new URLSearchParams(source.open_url.split("?")[1]).get("page")) || 1;
}

export function SourcePanel({ source, onClose }: { source: AnswerSource; onClose: () => void }) {
  const page = useFilePage(source.file_id, pageOf(source));
  return (
    <aside
      aria-label="Source"
      className="fixed inset-0 z-20 flex flex-col border-l border-line bg-surface xl:static xl:w-md xl:shrink-0"
    >
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold break-all">{source.file}</h2>
          <p className="text-sm text-ink-soft">
            {formatLocation(source)}
            {source.section && `, ${source.section}`}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close source"
          onClick={onClose}
          className="rounded p-1.5 text-ink-soft hover:bg-ink/5"
        >
          <X className="size-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <QueryView query={page}>
          {(data) => <PageText page={data} quote={source.quote} row={source.row} />}
        </QueryView>
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
        <span className="font-mono text-xs text-ink-soft" title={source.sha256}>
          Checksum {shortHash(source.sha256)}
        </span>
        <a
          href={source.open_url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 font-medium text-brand hover:underline"
        >
          Open file <ExternalLink className="size-3.5" />
        </a>
      </footer>
    </aside>
  );
}
