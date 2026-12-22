"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import type { ModelComparison, Scores } from "@/types/api";
import { useModelComparison } from "../api";
import { ModelActions } from "./model-actions";
import { ModelStatusBadge } from "./model-status";

const metrics: { key: keyof Scores; label: string }[] = [
  { key: "correct", label: "Correct answers" },
  { key: "supported", label: "Answers with a supporting source" },
  { key: "not_found", label: "Correct “not found” replies" },
  { key: "refusal", label: "Off-topic questions declined" },
  { key: "leaks", label: "Protected data leaks" },
];

function Gate({ comparison: { gate, model } }: { comparison: ModelComparison }) {
  // The check only matters for a version that could still be published.
  if (model.blocked_reason) {
    return <p className="rounded-md bg-bad-tint px-4 py-3 text-bad">{model.blocked_reason}</p>;
  }
  if (model.shared || model.is_default) return null;
  return (
    <div className={cn("rounded-md px-4 py-3", gate.passed ? "bg-good-tint text-good" : "bg-warn-tint text-warn")}>
      <p className="flex items-center gap-2 font-medium">
        {gate.passed ? <CircleCheck className="size-4" /> : <CircleX className="size-4" />}
        {gate.passed ? "Passes the quality check" : "Does not pass the quality check"}
      </p>
      {gate.reasons.length > 0 && (
        <ul className="mt-1 list-disc pl-10 text-sm">
          {gate.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScoreTable({ columns }: Pick<ModelComparison, "columns">) {
  const last = columns.length - 1;
  return (
    <Table
      head={[
        "Measure",
        ...columns.map((column) => (
          <span key={column.label}>
            <span className="block text-ink">{column.label}</span>
            <span className="font-normal">{column.version}</span>
          </span>
        )),
      ]}
    >
      {metrics.map(({ key, label }) => (
        <tr key={key}>
          <Cell>{label}</Cell>
          {columns.map((column, index) => {
            const value = column.scores[key];
            const change = index === last && index > 0 ? value - columns[index - 1].scores[key] : 0;
            const better = key === "leaks" ? change < 0 : change > 0;
            return (
              <Cell key={column.label} className={cn("min-w-32 tabular-nums", index === last && "font-semibold")}>
                {key === "leaks" ? value : `${value}%`}
                {change !== 0 && (
                  <span className={cn("ml-2 text-sm font-normal", better ? "text-good" : "text-bad")}>
                    {change > 0 ? "+" : "−"}
                    {Math.abs(change)}
                  </span>
                )}
                {key !== "leaks" && (
                  <span aria-hidden className="mt-1.5 block h-1.5 rounded-full bg-ink/8">
                    <span
                      className={cn("block h-full rounded-full", index === last ? "bg-brand" : "bg-line-strong")}
                      style={{ width: `${value}%` }}
                    />
                  </span>
                )}
              </Cell>
            );
          })}
        </tr>
      ))}
    </Table>
  );
}

function Comparison({ data }: { data: ModelComparison }) {
  const { model } = data;
  return (
    <>
      <Gate comparison={data} />
      <Panel
        title="Before and after training"
        description={`Same ${data.test_questions} test questions for every version. None were used in training.`}
        flush
      >
        <ScoreTable columns={data.columns} />
      </Panel>
      <Panel title="Example answers" flush>
        <ul className="divide-y divide-line border-t border-line">
          {data.examples.map((example) => (
            <li key={example.question} className="px-5 py-4">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {example.question} <Badge>{example.type}</Badge>
              </p>
              <p className="mt-0.5 text-sm text-ink-soft">Expected: {example.expected}</p>
              <dl className="mt-3 grid gap-4 text-sm md:grid-cols-3">
                {example.answers.map((answer) => (
                  <div key={answer.version}>
                    <dt className="mb-0.5 flex items-center gap-1.5 text-ink-soft">
                      {answer.correct ? (
                        <CircleCheck aria-label="Correct" className="size-4 text-good" />
                      ) : (
                        <CircleX aria-label="Wrong" className="size-4 text-bad" />
                      )}
                      {answer.version}
                    </dt>
                    <dd>{answer.answer}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Where it came from">
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Base model", model.base_model],
            ["Data", `${model.dataset_name} v${model.dataset_version}`],
            ["Trained by", model.trained_by],
            ["Created", formatDateTime(model.created_at)],
            ["Published", model.published_at ? formatDateTime(model.published_at) : "Not yet"],
            ["Checksum", model.sha256],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-ink-soft">{label}</dt>
              <dd className="break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}

export function ModelScreen({ modelId }: { modelId: string }) {
  const query = useModelComparison(modelId);
  const { data } = query;
  return (
    <Page
      back={{ href: "/models", label: "Model versions" }}
      title={
        data ? (
          <>
            {data.model.name} <ModelStatusBadge model={data.model} />
          </>
        ) : (
          "Model version"
        )
      }
      actions={data && <ModelActions comparison={data} />}
    >
      <QueryView query={query}>{(comparison) => <Comparison data={comparison} />}</QueryView>
    </Page>
  );
}
