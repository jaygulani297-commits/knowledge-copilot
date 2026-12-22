"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { Empty, QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useAnswerTrace } from "../api";

export function AnswerScreen({ messageId }: { messageId: string }) {
  const trace = useAnswerTrace(messageId);
  return (
    <Page back={{ href: "/dashboard", label: "Usage" }} title="How this answer was made" description={trace.data?.question}>
      <QueryView query={trace}>
        {(data) => (
          <>
            <Panel title="Checks" flush>
              <ul className="divide-y divide-line border-t border-line">
                {data.checks.map((check) => (
                  <li key={check.name} className="flex items-start gap-3 px-5 py-3">
                    {check.passed ? (
                      <CircleCheck aria-label="Passed" className="mt-0.5 size-4 shrink-0 text-good" />
                    ) : (
                      <CircleX aria-label="Failed" className="mt-0.5 size-4 shrink-0 text-bad" />
                    )}
                    <div>
                      <p className="font-medium">{check.name}</p>
                      <p className="text-sm text-ink-soft">{check.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Passages found" description="The five closest matches for this user's files." flush>
              {data.retrieved.length === 0 ? (
                <Empty title="Nothing matched this question" />
              ) : (
                <Table head={["File", "Location", "Match", "Used in the answer"]}>
                  {data.retrieved.map((item, index) => (
                    <tr key={index}>
                      <Cell className="font-medium">{item.file}</Cell>
                      <Cell className="whitespace-nowrap">{item.location}</Cell>
                      <Cell className="tabular-nums">{item.score.toFixed(2)}</Cell>
                      <Cell>{item.used ? "Yes" : "No"}</Cell>
                    </tr>
                  ))}
                </Table>
              )}
            </Panel>
            <Panel title="Details">
              <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ["Model version", data.model_version],
                  ["Asked", formatDateTime(data.asked_at)],
                  ["Request", data.request_id],
                  ...data.timings.map((item) => [item.step, `${formatNumber(item.ms)} ms`]),
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-ink-soft">{label}</dt>
                    <dd className="tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          </>
        )}
      </QueryView>
    </Page>
  );
}
