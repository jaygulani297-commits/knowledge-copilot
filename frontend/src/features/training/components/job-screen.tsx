"use client";

import { Layers, RotateCw, Square } from "lucide-react";
import { useState } from "react";
import { LossChart } from "@/components/charts/loss-chart";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { ProgressBar } from "@/components/ui/progress";
import { Empty, ErrorNote, QueryView } from "@/components/ui/states";
import { formatDateTime, formatTime, formatUsd } from "@/lib/format";
import type { TrainingJobDetail } from "@/types/api";
import { isActive, useTrainingAction, useTrainingJob } from "../api";
import { JobStatusBadge } from "./job-status";

function JobActions({ job }: { job: TrainingJobDetail }) {
  const action = useTrainingAction(job.id);
  const [confirming, setConfirming] = useState(false);
  const canResume = job.status === "failed" || job.status === "cancelled";
  return (
    <>
      {isActive(job.status) && (
        <Button variant="danger" onClick={() => setConfirming(true)}>
          <Square /> Cancel run
        </Button>
      )}
      {canResume && (
        <Button disabled={action.isPending} onClick={() => action.mutate("resume")}>
          <RotateCw /> {job.checkpoint_step ? `Resume from step ${job.checkpoint_step}` : "Start again"}
        </Button>
      )}
      {job.status === "completed" && job.model_version_id && (
        <ButtonLink href={`/models/${job.model_version_id}`}>
          <Layers /> Compare this version
        </ButtonLink>
      )}
      {action.error && !confirming && <ErrorNote error={action.error} />}
      {confirming && (
        <Dialog title="Cancel this run?" onClose={() => setConfirming(false)}>
          <p>Training stops now. You can resume later from the last saved checkpoint.</p>
          {action.error && (
            <div className="mt-4">
              <ErrorNote error={action.error} />
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep training
            </Button>
            <Button
              variant="danger"
              disabled={action.isPending}
              onClick={() => action.mutate("cancel", { onSuccess: () => setConfirming(false) })}
            >
              Cancel run
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function JobDetail({ job }: { job: TrainingJobDetail }) {
  const step = Math.round((job.progress / 100) * job.total_steps);
  const facts: [string, string][] = [
    ["Data", `${job.dataset_name} v${job.dataset_version}`],
    ["Base model", job.base_model],
    ["Preset", job.preset === "quick" ? "Quick" : "Standard"],
    ["Epochs", String(job.settings.epochs)],
    ["Learning rate", String(job.settings.learning_rate)],
    ["LoRA rank", String(job.settings.lora_rank)],
    ["Batch size", String(job.settings.batch_size)],
    ["GPU", job.gpu],
    ["Code version", job.code_version],
    ["Cost so far", formatUsd(job.cost_usd)],
    ["Started by", job.created_by],
    ["Created", formatDateTime(job.created_at)],
  ];
  return (
    <>
      {job.error && (
        <p role="alert" className="rounded-md bg-bad-tint px-4 py-3 text-bad">
          {job.error}
        </p>
      )}
      <Panel>
        <div className="mb-2 flex justify-between text-sm tabular-nums">
          <span>
            Step {step} of {job.total_steps}
          </span>
          <span className="font-medium">{job.progress}%</span>
        </div>
        <ProgressBar value={job.progress} label="Training progress" />
      </Panel>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <Panel title="Loss" description="How wrong the model is. Both lines should fall.">
            {job.loss.length === 0 ? (
              <Empty title="Waiting for the first steps" />
            ) : (
              <LossChart points={job.loss} totalSteps={job.total_steps} />
            )}
          </Panel>
          <Panel title="Log">
            <ol className="space-y-1.5 font-mono text-xs">
              {job.logs.map((line, index) => (
                <li key={index} className="flex gap-4">
                  <time className="shrink-0 text-ink-soft" dateTime={line.at}>
                    {formatTime(line.at)}
                  </time>
                  {line.message}
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <Panel title="Details">
          <dl className="space-y-2 text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="shrink-0 text-ink-soft">{label}</dt>
                <dd className="text-right">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </>
  );
}

export function JobScreen({ jobId }: { jobId: string }) {
  const query = useTrainingJob(jobId);
  const job = query.data;
  return (
    <Page
      back={{ href: "/training", label: "Training" }}
      title={
        job ? (
          <>
            {job.name} <JobStatusBadge status={job.status} />
          </>
        ) : (
          "Training run"
        )
      }
      actions={job && <JobActions job={job} />}
    >
      <QueryView query={query}>{(data) => <JobDetail job={data} />}</QueryView>
    </Page>
  );
}
