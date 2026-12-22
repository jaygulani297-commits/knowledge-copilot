"use client";

import Link from "next/link";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { Empty, QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { useModels } from "../api";
import { ModelStatusBadge } from "./model-status";

export function ModelsScreen() {
  const models = useModels();
  return (
    <Page
      title="Model versions"
      description="Compare a version with the base model, publish it, or go back to an earlier one."
    >
      <QueryView query={models}>
        {(list) => (
          <Panel flush>
            {list.length === 0 ? (
              <Empty title="No versions yet">Finish a training run to create one.</Empty>
            ) : (
              <Table head={["Version", "Status", "Correct", "With source", "Leaks", "Trained on", "Created"]}>
                {list.map((model) => (
                  <tr key={model.id}>
                    <Cell>
                      <Link href={`/models/${model.id}`} className="font-medium text-brand hover:underline">
                        {model.name}
                      </Link>
                      <p className="text-ink-soft">{model.base_model}</p>
                    </Cell>
                    <Cell>
                      <ModelStatusBadge model={model} />
                    </Cell>
                    <Cell className="tabular-nums">{model.scores.correct}%</Cell>
                    <Cell className="tabular-nums">{model.scores.supported}%</Cell>
                    <Cell className="tabular-nums">{model.scores.leaks}</Cell>
                    <Cell>
                      {model.dataset_name} v{model.dataset_version}
                    </Cell>
                    <Cell className="whitespace-nowrap">
                      {formatDate(model.created_at)}
                      <p className="text-ink-soft">{model.trained_by}</p>
                    </Cell>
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
