"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { Empty, ErrorNote, QueryView } from "@/components/ui/states";
import { useDatasets } from "@/features/datasets/api";
import { cn } from "@/lib/cn";
import { formatMinutes, formatNumber, formatUsd } from "@/lib/format";
import type { Dataset, Preset, TrainingSettings } from "@/types/api";
import { useStartTraining, useTrainingEstimate } from "../api";

const presets: { id: Preset; label: string; text: string }[] = [
  { id: "quick", label: "Quick", text: "One pass over the examples. Good for checking the data." },
  { id: "standard", label: "Standard", text: "Three passes. Use this for a version you plan to publish." },
];

const settingFields: { key: keyof TrainingSettings; label: string; hint: string; min: number; max: number; step: number }[] = [
  { key: "epochs", label: "Epochs", hint: "Passes over all examples, 1 to 10", min: 1, max: 10, step: 1 },
  { key: "learning_rate", label: "Learning rate", hint: "0.00001 to 0.001", min: 0.00001, max: 0.001, step: 0.00001 },
  { key: "lora_rank", label: "LoRA rank", hint: "Size of the add-on, 4 to 64", min: 4, max: 64, step: 4 },
  { key: "batch_size", label: "Batch size", hint: "Examples per step, 1 to 16", min: 1, max: 16, step: 1 },
];

function TrainingForm({ datasets, initialId }: { datasets: Dataset[]; initialId?: string }) {
  const router = useRouter();
  const start = useStartTraining();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [datasetId, setDatasetId] = useState(
    () => (datasets.find((item) => item.id === initialId) ?? datasets[0]).id,
  );
  const [preset, setPreset] = useState<Preset>("standard");
  // Text while typing, so a field can be emptied before a new number goes in.
  const [changes, setChanges] = useState<Partial<Record<keyof TrainingSettings, string>>>({});

  const dataset = datasets.find((item) => item.id === datasetId) ?? datasets[0];
  const defaults = useTrainingEstimate(preset, dataset.id).data?.settings;
  const epochs = Math.min(Math.max(Math.round(Number(changes.epochs)) || 0, 0), 10) || undefined;
  const estimate = useTrainingEstimate(preset, dataset.id, epochs);
  const quotaLeft = estimate.data ? estimate.data.quota.limit - estimate.data.quota.used : 0;
  const blocked =
    dataset.status !== "ready"
      ? "This data set is still being processed."
      : estimate.data?.examples === 0
        ? "This data set has no training examples yet."
        : estimate.data && quotaLeft <= 0
          ? "You have used all training runs for this month."
          : null;

  return (
    <form
      className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!defaults || blocked) return;
        const settings = { ...defaults };
        for (const { key } of settingFields) if (changes[key]) settings[key] = Number(changes[key]);
        start.mutate(
          { key: requestKey, dataset_id: dataset.id, dataset_version: dataset.latest_version, preset, settings },
          { onSuccess: (job) => router.push(`/training/${job.id}`) },
        );
      }}
    >
      <div className="space-y-6">
        <Panel title="Data">
          <Field label="Data set" hint="Training uses the latest version.">
            {(field) => (
              <Select {...field} value={dataset.id} onChange={(event) => setDatasetId(event.target.value)}>
                {datasets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} (version {item.latest_version})
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </Panel>

        <Panel title="Settings">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Preset</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {presets.map((item) => (
                <label
                  key={item.id}
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-md border border-line-strong p-4",
                    preset === item.id && "border-brand bg-brand-tint/50",
                  )}
                >
                  <input
                    type="radio"
                    name="preset"
                    className="mt-1 accent-brand"
                    checked={preset === item.id}
                    onChange={() => {
                      setPreset(item.id);
                      setChanges({});
                    }}
                  />
                  <span>
                    <span className="block font-medium">{item.label}</span>
                    <span className="text-sm text-ink-soft">{item.text}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-medium text-brand">Advanced settings</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {settingFields.map(({ key, label, hint, ...limits }) => (
                <Field key={key} label={label} hint={hint}>
                  {(field) => (
                    <Input
                      {...field}
                      {...limits}
                      type="number"
                      required
                      value={changes[key] ?? defaults?.[key] ?? ""}
                      onChange={(event) => setChanges((current) => ({ ...current, [key]: event.target.value }))}
                    />
                  )}
                </Field>
              ))}
            </div>
          </details>
        </Panel>
      </div>

      <Panel title="Estimate">
        <QueryView query={estimate}>
          {(data) => (
            <dl className="space-y-2">
              {[
                ["Training examples", formatNumber(data.examples)],
                ["Time", `About ${formatMinutes(data.minutes)}`],
                ["Cost", formatUsd(data.cost_usd)],
                ["Runs left this month", `${quotaLeft} of ${data.quota.limit}`],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-ink-soft">{label}</dt>
                  <dd className="font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </QueryView>
        {blocked && <p className="mt-4 rounded-md bg-warn-tint px-3 py-2 text-sm text-warn">{blocked}</p>}
        {start.error && (
          <div className="mt-4">
            <ErrorNote error={start.error} />
          </div>
        )}
        <Button
          type="submit"
          className="mt-5 w-full"
          disabled={!defaults || !estimate.data || blocked !== null || start.isPending || start.isSuccess}
        >
          Start training
        </Button>
      </Panel>
    </form>
  );
}

export function NewTrainingScreen({ datasetId }: { datasetId?: string }) {
  const datasets = useDatasets();
  return (
    <Page back={{ href: "/training", label: "Training" }} title="Start training">
      <QueryView query={datasets}>
        {(list) => {
          const usable = list.filter((item) => item.latest_version > 0);
          if (usable.length > 0) return <TrainingForm datasets={usable} initialId={datasetId} />;
          return (
            <Panel>
              <Empty title="Upload files first">
                <p className="mb-4">Training needs a data set with at least one file.</p>
                <ButtonLink href="/datasets">Go to data sets</ButtonLink>
              </Empty>
            </Panel>
          );
        }}
      </QueryView>
    </Page>
  );
}
