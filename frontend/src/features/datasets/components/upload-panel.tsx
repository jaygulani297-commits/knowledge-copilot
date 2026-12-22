"use client";

import { FileUp, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { ErrorNote } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { accessGroupLabel, formatBytes, plural } from "@/lib/format";
import type { AccessGroup, UploadResult } from "@/types/api";
import { useUploadFiles } from "../api";
import { checkUpload, UPLOAD_KINDS } from "../upload-rules";

const groups = Object.keys(accessGroupLabel) as AccessGroup[];

function resultText({ added, unchanged, version }: UploadResult) {
  const same = unchanged.length ? ` ${plural(unchanged.length, "file")} already here, so skipped.` : "";
  if (added.length === 0) return `Nothing new to add.${same}`;
  return `${plural(added.length, "file")} added as version ${version}.${same}`;
}

export function UploadPanel({ datasetId }: { datasetId: string }) {
  const upload = useUploadFiles(datasetId);
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [access, setAccess] = useState<AccessGroup>("all_staff");
  const [dragging, setDragging] = useState(false);

  const add = (list: FileList) => {
    const chosen = Array.from(list);
    upload.reset();
    setProblems(chosen.map(checkUpload).filter((problem) => problem !== null));
    const valid = chosen.filter((file) => checkUpload(file) === null);
    // Choosing a file with the same name again replaces the first choice.
    setFiles((current) => [
      ...current.filter((file) => !valid.some((item) => item.name === file.name)),
      ...valid,
    ]);
  };

  return (
    <Panel title="Add files" description="Each upload makes a new version. Earlier versions stay as they were.">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          add(event.dataTransfer.files);
        }}
        className={cn(
          "flex flex-wrap items-center gap-4 rounded-md border border-dashed border-line-strong px-5 py-6",
          dragging && "border-brand bg-brand-tint/50",
        )}
      >
        <FileUp className="size-6 text-ink-soft" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Drop files here</p>
          <p className="text-sm text-ink-soft">PDF, DOCX, XLSX, CSV, MD, TXT or JSONL, up to 25 MB each</p>
        </div>
        <Button variant="secondary" onClick={() => input.current?.click()}>
          Choose files
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Files to upload"
          accept={UPLOAD_KINDS.map((kind) => `.${kind}`).join(",")}
          onChange={(event) => {
            if (event.target.files) add(event.target.files);
            event.target.value = "";
          }}
        />
      </div>

      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-sm text-bad">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <div className="mt-4 space-y-4">
          <ul className="divide-y divide-line rounded-md border border-line">
            {files.map((file) => (
              <li key={file.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="text-ink-soft tabular-nums">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles((current) => current.filter((item) => item !== file))}
                  className="rounded p-1 text-ink-soft hover:bg-ink/5"
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="w-72">
              <Field label="Who can see these files" hint="Only files open to all staff are used for training.">
                {(field) => (
                  <Select
                    {...field}
                    value={access}
                    onChange={(event) => setAccess(event.target.value as AccessGroup)}
                  >
                    {groups.map((group) => (
                      <option key={group} value={group}>
                        {accessGroupLabel[group]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <Button
              disabled={upload.isPending}
              onClick={() => upload.mutate({ files, access }, { onSuccess: () => setFiles([]) })}
            >
              {upload.isPending ? "Uploading" : `Upload ${plural(files.length, "file")}`}
            </Button>
          </div>
        </div>
      )}

      {upload.error && (
        <div className="mt-4">
          <ErrorNote error={upload.error} />
        </div>
      )}
      {upload.data && (
        <p role="status" className="mt-4 rounded-md bg-good-tint px-4 py-2.5 text-sm text-good">
          {resultText(upload.data)}
        </p>
      )}
    </Panel>
  );
}
