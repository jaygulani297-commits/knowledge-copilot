"use client";

import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useCustomers, usePlatformTraining } from "../api";

export function CustomersScreen() {
  const customers = useCustomers();
  const training = usePlatformTraining();
  return (
    <Page title="Customers" description="Counts only. The platform team cannot open a customer's files or questions.">
      <QueryView query={customers}>
        {(list) => (
          <Panel flush>
            <Table head={["Customer", "Users", "Data sets", "Training runs", "Model versions", "Questions"]}>
              {list.map((item) => (
                <tr key={item.customer_id} className="tabular-nums">
                  <Cell className="font-medium">{item.name}</Cell>
                  <Cell>{formatNumber(item.users)}</Cell>
                  <Cell>{formatNumber(item.datasets)}</Cell>
                  <Cell>{formatNumber(item.training_jobs)}</Cell>
                  <Cell>{formatNumber(item.models)}</Cell>
                  <Cell>{formatNumber(item.questions)}</Cell>
                </tr>
              ))}
            </Table>
          </Panel>
        )}
      </QueryView>
      <QueryView query={training}>
        {({ runs, audit }) => (
          <>
            <h2 className="text-base font-semibold">Training runs</h2>
            <Panel flush>
              <Table head={["Customer", "Version", "Status", "Preset", "GPU", "Minutes", "Correct", "Code", "Started by", "Created"]}>
                {runs.map((run) => (
                  <tr key={run.id} className="tabular-nums">
                    <Cell className="font-medium">{run.customer_name}</Cell>
                    <Cell>{run.model}</Cell>
                    <Cell>{run.version_status ? `${run.status}, ${run.version_status}` : run.status}</Cell>
                    <Cell>{run.preset}</Cell>
                    <Cell>{run.gpu}</Cell>
                    <Cell>{run.minutes ?? "–"}</Cell>
                    <Cell>{run.correct === null ? "–" : `${run.correct}%`}</Cell>
                    <Cell>{run.code_version}</Cell>
                    <Cell>{run.started_by}</Cell>
                    <Cell>{formatDateTime(run.created_at)}</Cell>
                  </tr>
                ))}
              </Table>
            </Panel>
            <h2 className="text-base font-semibold">Training and version audit</h2>
            <Panel flush>
              <Table head={["When", "Customer", "Who", "Action", "Version"]}>
                {audit.map((entry) => (
                  <tr key={entry.id}>
                    <Cell>{formatDateTime(entry.at)}</Cell>
                    <Cell>{entry.customer_name}</Cell>
                    <Cell>{entry.actor}</Cell>
                    <Cell>{entry.action}</Cell>
                    <Cell className="font-medium">{entry.target}</Cell>
                  </tr>
                ))}
              </Table>
            </Panel>
          </>
        )}
      </QueryView>
    </Page>
  );
}
