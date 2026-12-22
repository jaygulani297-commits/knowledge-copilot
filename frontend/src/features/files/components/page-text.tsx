"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import type { FilePage } from "@/types/api";

function Highlighted({ text, quote }: { text: string; quote?: string }) {
  const start = quote ? text.indexOf(quote) : -1;
  if (!quote || start < 0) return text;
  return (
    <>
      {text.slice(0, start)}
      <mark className="bg-mark px-0.5 text-ink">{quote}</mark>
      {text.slice(start + quote.length)}
    </>
  );
}

/** The text of one page or sheet, with the cited quote or row highlighted. */
export function PageText({ page, quote, row }: { page: FilePage; quote?: string; row?: number | null }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    container.current?.querySelector("mark, [data-cited]")?.scrollIntoView({ block: "center" });
  }, [page, quote, row]);

  if (page.blocks.length === 0) {
    return <p className="text-ink-soft">There is no readable text on this page.</p>;
  }

  if (page.blocks[0].row !== null) {
    return (
      <div ref={container} className="overflow-x-auto">
        <table className="w-full font-mono text-xs">
          <tbody>
            {page.blocks.map((block) => (
              <tr
                key={block.row}
                data-cited={block.row === row ? true : undefined}
                className={cn("border-b border-line", block.row === row && "bg-mark-soft")}
              >
                <th scope="row" className="py-1.5 pr-3 pl-2 text-right font-normal text-ink-soft">
                  {block.row}
                </th>
                <td className="py-1.5 pr-2 whitespace-nowrap">
                  <Highlighted text={block.text} quote={block.row === row ? quote : undefined} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div ref={container} className="space-y-2.5 leading-relaxed">
      {page.blocks.map((block, index) => (
        <div key={index}>
          {block.section && block.section !== page.blocks[index - 1]?.section && (
            <h3 className="mt-4 mb-1 font-semibold">{block.section}</h3>
          )}
          <p>
            <Highlighted text={block.text} quote={quote} />
          </p>
        </div>
      ))}
    </div>
  );
}
