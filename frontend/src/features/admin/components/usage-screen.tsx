"use client";

import Link from "next/link";
import { QuestionsChart } from "@/components/charts/questions-chart";
import { Badge } from "@/components/ui/badge";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { Stat, StatRow } from "@/components/ui/stat";
import { Empty, QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { answerStatus } from "@/features/chat/components/message-view";
import { formatDateTime, formatNumber, formatUsd } from "@/lib/format";
import { useUsage } from "../api";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function UsageScreen() {
  const usage = useUsage();
  return (
    <Page title="Usage" description="The last 14 days in your organisation.">
      <QueryView query={usage}>
        {({ totals, daily, recent }) => (
          <>
            <StatRow>
              <Stat label="Questions" value={formatNumber(totals.questions)} />
              <Stat label="Not found" value={`${totals.not_found_rate.toFixed(1)}%`} />
              <Stat label="Rated helpful" value={`${Math.round(totals.helpful_rate)}%`} />
              <Stat label="95% answered within" value={seconds(totals.p95_ms)} />
              <Stat label="AI cost" value={formatUsd(totals.ai_cost_usd)} />
              <Stat label="Errors" value={formatNumber(totals.errors)} />
            </StatRow>
            <Panel title="Questions per day">
              <QuestionsChart daily={daily} />
            </Panel>
            <Panel title="Recent questions" flush>
              {recent.length === 0 ? (
                <Empty title="No questions yet">Questions asked in chat are listed here.</Empty>
              ) : (
                <Table head={["Question", "Result", "Version", "Time", "Asked"]}>
                  {recent.map((item) => (
                    <tr key={item.message_id}>
                      <Cell>
                        <Link href={`/answers/${item.message_id}`} className="font-medium text-brand hover:underline">
                          {item.question}
                        </Link>
                      </Cell>
                      <Cell>
                        <Badge tone={answerStatus[item.status].tone}>{answerStatus[item.status].label}</Badge>
                      </Cell>
                      <Cell className="whitespace-nowrap">{item.model_version}</Cell>
                      <Cell className="whitespace-nowrap tabular-nums">{seconds(item.ms)}</Cell>
                      <Cell className="whitespace-nowrap">{formatDateTime(item.asked_at)}</Cell>
                    </tr>
                  ))}
                </Table>
              )}
            </Panel>
          </>
        )}
      </QueryView>
    </Page>
  );
}
