import { EyeOff, FileWarning, Lock, ShieldAlert, Trash2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { Stat, StatRow } from "@/components/ui/stat";
import { Empty } from "@/components/ui/states";
import { Cell, Table } from "@/components/ui/table";
import { useUser } from "@/features/auth/session";
import { accessGroupLabel, formatBytes, formatDate, formatNumber, shortHash } from "@/lib/format";
import type { DatasetVersion, DatasetWarning, SourceFile } from "@/types/api";
import { DeleteFileDialog } from "./delete-file-dialog";

const warningIcon: Record<DatasetWarning["kind"], LucideIcon> = {
  hidden_instruction: ShieldAlert,
  personal_data: EyeOff,
  restricted: Lock,
  unreadable: FileWarning,
};

export function VersionView({ version }: { version: DatasetVersion }) {
  const user = useUser();
  const { summary, warnings, files } = version;
  const [deleting, setDeleting] = useState<SourceFile | null>(null);
  return (
    <>
      <StatRow>
        <Stat label="Files" value={formatNumber(summary.files)} />
        <Stat label="Pages read" value={formatNumber(summary.pages)} />
        <Stat label="Pages skipped" value={formatNumber(summary.pages_skipped)} />
        <Stat label="Examples" value={formatNumber(summary.examples)} />
        <Stat label="Personal data masked" value={formatNumber(summary.personal_data_masked)} />
        <Stat label="Duplicates removed" value={formatNumber(summary.duplicates_removed)} />
      </StatRow>

      {warnings.length > 0 && (
        <Panel title="Things to know" flush>
          <ul className="divide-y divide-line border-t border-line">
            {warnings.map((warning, index) => {
              const Icon = warningIcon[warning.kind];
              return (
                <li key={index} className="flex gap-3 px-5 py-3 text-sm">
                  <Icon className="mt-0.5 size-4 shrink-0 text-warn" />
                  <div>
                    <p className="font-medium">
                      {warning.file_name}
                      {warning.location && <span className="font-normal text-ink-soft">, {warning.location}</span>}
                    </p>
                    <p className="text-ink-soft">{warning.message}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <Panel title={`Files in version ${version.version}`} flush>
        {files.length === 0 ? (
          <Empty title="No files in this version" />
        ) : (
          <Table head={["File", "Who can see it", "Training", "Pages", "Size", "Added", "Checksum", ""]}>
            {files.map((file) => (
              <tr key={file.id}>
                <Cell className="font-medium">
                  {user.access_groups.includes(file.access_group) ? (
                    <Link href={`/files/${file.id}`} className="text-brand hover:underline">
                      {file.file_name}
                    </Link>
                  ) : (
                    <span title="You are not in this file's access group">{file.file_name}</span>
                  )}
                </Cell>
                <Cell>
                  <Badge tone={file.access_group === "all_staff" ? "neutral" : "warn"}>
                    {accessGroupLabel[file.access_group]}
                  </Badge>
                </Cell>
                <Cell>{file.used_for_training ? "Used" : "Never used"}</Cell>
                <Cell className="tabular-nums">{file.page_count}</Cell>
                <Cell className="whitespace-nowrap tabular-nums">{formatBytes(file.size_bytes)}</Cell>
                <Cell className="whitespace-nowrap">{formatDate(file.uploaded_at)}</Cell>
                <Cell className="font-mono text-xs text-ink-soft" title={file.sha256}>
                  {shortHash(file.sha256)}
                </Cell>
                <Cell>
                  <button
                    type="button"
                    aria-label={`Delete ${file.file_name}`}
                    title="Delete file"
                    onClick={() => setDeleting(file)}
                    className="rounded p-1.5 text-ink-soft hover:bg-bad-tint hover:text-bad"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </Cell>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      {deleting && <DeleteFileDialog file={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}
