"use client";

import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { Empty, QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { useActivity } from "../api";

export function ActivityScreen() {
  const activity = useActivity();
  return (
    <Page title="Activity log" description="Who changed data, training runs and model versions.">
      <QueryView query={activity}>
        {(list) => (
          <Panel flush>
            {list.length === 0 ? (
              <Empty title="Nothing has happened yet" />
            ) : (
              <Table head={["When", "Who", "Action", "Item", "Detail"]}>
                {list.map((entry) => (
                  <tr key={entry.id}>
                    <Cell className="whitespace-nowrap text-ink-soft">{formatDateTime(entry.at)}</Cell>
                    <Cell>{entry.actor}</Cell>
                    <Cell className="font-medium">{entry.action}</Cell>
                    <Cell>{entry.target}</Cell>
                    <Cell className="text-ink-soft">{entry.detail}</Cell>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>
        )}
      </QueryView>
    </Page>
  );
}
