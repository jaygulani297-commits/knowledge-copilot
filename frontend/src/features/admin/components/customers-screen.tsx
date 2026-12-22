"use client";

import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import { useCustomers } from "../api";

export function CustomersScreen() {
  const customers = useCustomers();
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
    </Page>
  );
}
