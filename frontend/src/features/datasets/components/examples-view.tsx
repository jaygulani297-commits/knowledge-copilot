"use client";

import { Check, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { Empty, ErrorNote, QueryView } from "@/components/ui/states";
import { plural } from "@/lib/format";
import type { ExampleInput, ExampleOrigin, ExampleStatus, TrainingExample } from "@/types/api";
import { useExamples, useSaveExample } from "../api";

const statusBadge: Record<ExampleStatus, { label: string; tone: Tone }> = {
  pending: { label: "To review", tone: "warn" },
  kept: { label: "Kept", tone: "good" },
  removed: { label: "Removed", tone: "neutral" },
};
const originLabel: Record<ExampleOrigin, string> = {
  generated: "Made from a file",
  uploaded: "Added by hand",
  feedback: "From feedback",
};
const emptyExample: ExampleInput = { question: "", answer: "", source_file: "", location: "", quote: "" };

function ExampleDialog({
  datasetId,
  example,
  onClose,
}: {
  datasetId: string;
  example: TrainingExample | null;
  onClose: () => void;
}) {
  const save = useSaveExample(datasetId);
  const [form, setForm] = useState<ExampleInput>(example ?? emptyExample);
  const set = (patch: Partial<ExampleInput>) => setForm((current) => ({ ...current, ...patch }));

  return (
    <Dialog title={example ? "Edit example" : "Add an example"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const { question, answer, source_file, location, quote } = form;
          // Editing keeps the source; only the wording can change.
          const body = example
            ? { id: example.id, question, answer, quote }
            : { question, answer, source_file, location, quote };
          save.mutate(body, { onSuccess: onClose });
        }}
      >
        <Field label="Question">
          {(field) => (
            <Textarea {...field} autoFocus required rows={2} value={form.question} onChange={(e) => set({ question: e.target.value })} />
          )}
        </Field>
        <Field label="Answer">
          {(field) => (
            <Textarea {...field} required rows={3} value={form.answer} onChange={(e) => set({ answer: e.target.value })} />
          )}
        </Field>
        {!example && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Source file">
              {(field) => (
                <Input {...field} value={form.source_file} onChange={(e) => set({ source_file: e.target.value })} />
              )}
            </Field>
            <Field label="Page or row">
              {(field) => <Input {...field} value={form.location} onChange={(e) => set({ location: e.target.value })} />}
            </Field>
          </div>
        )}
        <Field label="Exact words from the source">
          {(field) => <Textarea {...field} rows={2} value={form.quote} onChange={(e) => set({ quote: e.target.value })} />}
        </Field>
        {save.error && <ErrorNote error={save.error} />}
        <div className="flex justify-end">
          <Button type="submit" disabled={save.isPending}>
            Save example
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ExampleRow({ example, onEdit }: { example: TrainingExample; onEdit: () => void }) {
  const save = useSaveExample(example.dataset_id);
  const setStatus = (status: ExampleStatus) => save.mutate({ id: example.id, status });
  const status = statusBadge[example.status];
  return (
    <li className="flex flex-wrap items-start gap-4 px-5 py-4">
      <div className="min-w-64 flex-1">
        <p className="font-medium">{example.question}</p>
        <p className="mt-0.5">{example.answer}</p>
        {example.quote && (
          <p className="mt-2 text-sm text-ink-soft">
            <span className="bg-mark-soft px-0.5">“{example.quote}”</span> {example.source_file}, {example.location}
          </p>
        )}
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          <Badge tone={status.tone}>{status.label}</Badge>
          {example.split === "test" && <Badge tone="brand">Test only</Badge>}
          {originLabel[example.origin]}
        </p>
        {save.error && (
          <div className="mt-2">
            <ErrorNote error={save.error} />
          </div>
        )}
      </div>
      <div className="flex gap-1.5">
        {example.status === "pending" && (
          <Button variant="secondary" size="sm" disabled={save.isPending} onClick={() => setStatus("kept")}>
            <Check /> Keep
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onEdit}>
          <Pencil /> Edit
        </Button>
        {example.status === "removed" ? (
          <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => setStatus("kept")}>
            <Undo2 /> Restore
          </Button>
        ) : (
          <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => setStatus("removed")}>
            <Trash2 /> Remove
          </Button>
        )}
      </div>
    </li>
  );
}

export function ExamplesView({ datasetId }: { datasetId: string }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ExampleStatus | "all">("all");
  const term = useDeferredValue(search.trim());
  const examples = useExamples(datasetId, term, status);
  const filtered = term !== "" || status !== "all";
  const [editing, setEditing] = useState<TrainingExample | "new" | null>(null);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Search examples"
          placeholder="Search examples"
          className="w-full sm:w-72"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Select
          aria-label="Show"
          className="w-auto"
          value={status}
          onChange={(event) => setStatus(event.target.value as ExampleStatus | "all")}
        >
          <option value="all">All examples</option>
          <option value="pending">To review</option>
          <option value="kept">Kept</option>
          <option value="removed">Removed</option>
        </Select>
        <Button variant="secondary" className="sm:ml-auto" onClick={() => setEditing("new")}>
          <Plus /> Add example
        </Button>
      </div>
      <QueryView query={examples}>
        {({ pages }) => {
          const shown = pages.flatMap((page) => page.items);
          const total = pages[0].total;
          return (
            <Panel
              title={plural(total, "example")}
              description="Test-only examples measure the model and are never used to train it."
              flush
            >
              {shown.length === 0 ? (
                <Empty title={filtered ? "No examples match" : "No examples yet"}>
                  {filtered ? "Try another word or show all examples." : "Add one by hand to get started."}
                </Empty>
              ) : (
                <ul className="divide-y divide-line border-t border-line">
                  {shown.map((example) => (
                    <ExampleRow key={example.id} example={example} onEdit={() => setEditing(example)} />
                  ))}
                </ul>
              )}
              {examples.hasNextPage && (
                <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
                  <span className="text-ink-soft tabular-nums">
                    Showing {shown.length} of {total}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={examples.isFetchingNextPage}
                    onClick={() => examples.fetchNextPage()}
                  >
                    Show more
                  </Button>
                </div>
              )}
            </Panel>
          );
        }}
      </QueryView>
      {editing && (
        <ExampleDialog
          datasetId={datasetId}
          example={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
