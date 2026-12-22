import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A table that scrolls inside its panel on narrow screens. */
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-y border-line bg-canvas/60 text-ink-soft">
            {head.map((label, index) => (
              <th key={index} scope="col" className="px-5 py-2 font-medium whitespace-nowrap">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Cell({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("px-5 py-3 align-top", className)} {...props} />;
}
