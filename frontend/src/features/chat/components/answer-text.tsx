import type { AnswerSource } from "@/types/api";

/** Turns [1] markers into buttons that open the matching source. */
export function AnswerText({
  text,
  sources = [],
  onOpenSource,
}: {
  text: string;
  sources?: AnswerSource[];
  onOpenSource?: (source: AnswerSource) => void;
}) {
  return (
    <p className="leading-relaxed whitespace-pre-wrap">
      {text.split(/(\[\d+\])/).map((part, index) => {
        const id = part.match(/^\[(\d+)\]$/)?.[1];
        if (!id) return part;
        const source = sources.find((item) => item.id === Number(id));
        if (!source || !onOpenSource) return null;
        return (
          <button
            key={index}
            type="button"
            aria-label={`Open source ${id}: ${source.file}`}
            onClick={() => onOpenSource(source)}
            className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded bg-mark px-1 align-[1px] text-xs font-semibold text-ink hover:bg-[#ffd75c]"
          >
            {id}
          </button>
        );
      })}
    </p>
  );
}
