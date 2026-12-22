"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { ProgressBar } from "@/components/ui/progress";
import { Empty, QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { formatDateTime, formatUsd } from "@/lib/format";
import { isActive, useTrainingJobs } from "../api";
import { JobStatusBadge } from "./job-status";

export function TrainingScreen() {
  const jobs = useTrainingJobs();
  return (
    <Page
      title="Training"
      description="Each finished run saves a draft version for you to compare and publish."
      actions={
        <ButtonLink href="/training/new">
          <Plus /> Start training
        </ButtonLink>
      }
    >
      <QueryView query={jobs}>
        {(list) => (
          <Panel flush>
            {list.length === 0 ? (
              <Empty title="No training runs yet">Choose a data set and start your first run.</Empty>
            ) : (
              <Table head={["Run", "Status", "Progress", "Data", "Cost", "Started by"]}>
                {list.map((job) => (
                  <tr key={job.id}>
                    <Cell>
                      <Link href={`/training/${job.id}`} className="font-medium text-brand hover:underline">
                        {job.name}
                      </Link>
                      <p className="text-ink-soft">{job.preset === "quick" ? "Quick" : "Standard"}</p>
                    </Cell>
                    <Cell>
                      <JobStatusBadge status={job.status} />
                    </Cell>
                    <Cell className="min-w-36">
                      {isActive(job.status) && <ProgressBar value={job.progress} label={`${job.name} progress`} />}
                      <span className="text-ink-soft tabular-nums">{job.progress}%</span>
                    </Cell>
                    <Cell>
                      {job.dataset_name} v{job.dataset_version}
                    </Cell>
                    <Cell className="tabular-nums">{formatUsd(job.cost_usd)}</Cell>
                    <Cell className="whitespace-nowrap">
                      {job.created_by}
                      <p className="text-ink-soft">{formatDateTime(job.created_at)}</p>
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
