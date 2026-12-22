"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorNote, QueryView } from "@/components/ui/states";
import { plural } from "@/lib/format";
import type { SourceFile } from "@/types/api";
import { useDeleteFile, useDeleteImpact } from "../api";

export function DeleteFileDialog({ file, onClose }: { file: SourceFile; onClose: () => void }) {
  const impact = useDeleteImpact(file.id);
  const remove = useDeleteFile();
  return (
    <Dialog title={`Delete ${file.file_name}?`} onClose={onClose}>
      <p>The file, its text and its search entries are removed. This cannot be undone.</p>
      <div className="mt-4">
        <QueryView query={impact}>
          {({ examples, model_versions, running_jobs }) => (
            <ul className="list-disc space-y-1 rounded-md bg-warn-tint py-3 pr-4 pl-8 text-sm text-warn">
              <li>{plural(examples, "training example")} from this file will be deleted.</li>
              {model_versions.map((model) => (
                <li key={model.id}>
                  {model.name} was trained on it and will be retired
                  {model.is_default ? ". It is the version in use now." : "."}
                </li>
              ))}
              {running_jobs.map((name) => (
                <li key={name}>The training run for {name} will be cancelled.</li>
              ))}
            </ul>
          )}
        </QueryView>
      </div>
      {remove.error && (
        <div className="mt-4">
          <ErrorNote error={remove.error} />
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Keep file
        </Button>
        <Button
          variant="danger"
          disabled={!impact.data || remove.isPending}
          onClick={() => remove.mutate(file.id, { onSuccess: onClose })}
        >
          Delete file
        </Button>
      </div>
    </Dialog>
  );
}
