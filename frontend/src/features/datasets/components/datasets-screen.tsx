"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { Empty, ErrorNote, QueryView } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { formatDate, formatNumber } from "@/lib/format";
import { useCreateDataset, useDatasets } from "../api";
import { DatasetStatusBadge } from "./status-badge";

function CreateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const create = useCreateDataset();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  return (
    <Dialog title="New data set" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate({ name, description }, { onSuccess: ({ id }) => router.push(`/datasets/${id}`) });
        }}
      >
        <Field label="Name">
          {(field) => (
            <Input
              {...field}
              autoFocus
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label="Description" hint="Optional. What these files cover.">
          {(field) => (
            <Textarea
              {...field}
              rows={2}
              maxLength={200}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </Field>
        {create.error && <ErrorNote error={create.error} />}
        <div className="flex justify-end">
          <Button type="submit" disabled={create.isPending || !name.trim()}>
            Create data set
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function DatasetsScreen() {
  const datasets = useDatasets();
  const [creating, setCreating] = useState(false);
  return (
    <Page
      title="Data sets"
      description="Your files and the question and answer examples made from them."
      actions={
        <Button onClick={() => setCreating(true)}>
          <Plus /> New data set
        </Button>
      }
    >
      <QueryView query={datasets}>
        {(list) => (
          <Panel flush>
            {list.length === 0 ? (
              <Empty title="No data sets yet">Create one, then upload your ESG files.</Empty>
            ) : (
              <Table head={["Name", "Status", "Version", "Files", "Examples", "Updated"]}>
                {list.map((item) => (
                  <tr key={item.id}>
                    <Cell>
                      <Link href={`/datasets/${item.id}`} className="font-medium text-brand hover:underline">
                        {item.name}
                      </Link>
                      <p className="text-ink-soft">{item.description}</p>
                    </Cell>
                    <Cell>
                      <DatasetStatusBadge status={item.status} />
                    </Cell>
                    <Cell>{item.latest_version ? `v${item.latest_version}` : "None"}</Cell>
                    <Cell className="tabular-nums">{formatNumber(item.file_count)}</Cell>
                    <Cell className="tabular-nums">{formatNumber(item.example_count)}</Cell>
                    <Cell className="whitespace-nowrap">{formatDate(item.updated_at)}</Cell>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>
        )}
      </QueryView>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </Page>
  );
}
