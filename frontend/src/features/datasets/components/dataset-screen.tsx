"use client";

import { Cpu } from "lucide-react";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Empty, ErrorNote, Loading, QueryView } from "@/components/ui/states";
import { Tabs, type Tab } from "@/components/ui/tabs";
import { formatDateTime } from "@/lib/format";
import { useDataset, useDatasetVersions } from "../api";
import { ExamplesView } from "./examples-view";
import { DatasetStatusBadge } from "./status-badge";
import { UploadPanel } from "./upload-panel";
import { VersionView } from "./version-view";

type TabId = "files" | "examples";
const tabs: Tab<TabId>[] = [
  { id: "files", label: "Files" },
  { id: "examples", label: "Examples" },
];

function FilesTab({ datasetId }: { datasetId: string }) {
  const versions = useDatasetVersions(datasetId);
  // Null follows the newest version, so an upload shows up by itself.
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <>
      <UploadPanel datasetId={datasetId} />
      <QueryView query={versions}>
        {(list) => {
          const version = list.find((item) => item.version === chosen) ?? list[0];
          if (!version) return <Empty title="No files yet">Upload your first files above.</Empty>;
          return (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  aria-label="Data set version"
                  className="w-auto"
                  value={version.version}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setChosen(next === list[0].version ? null : next);
                  }}
                >
                  {list.map((item, index) => (
                    <option key={item.id} value={item.version}>
                      Version {item.version}
                      {index === 0 ? " (latest)" : ""}
                    </option>
                  ))}
                </Select>
                <DatasetStatusBadge status={version.status} />
                <span className="text-sm text-ink-soft">
                  {version.created_by}, {formatDateTime(version.created_at)}
                </span>
              </div>
              {version.status === "processing" ? (
                <Loading label="Reading the files, masking personal data and checking for problems" />
              ) : version.status === "failed" ? (
                <ErrorNote error={new Error("This version could not be processed. Upload the files again.")} />
              ) : (
                <VersionView version={version} />
              )}
            </>
          );
        }}
      </QueryView>
    </>
  );
}

export function DatasetScreen({ datasetId }: { datasetId: string }) {
  const dataset = useDataset(datasetId);
  const [tab, setTab] = useState<TabId>("files");
  return (
    <Page
      back={{ href: "/datasets", label: "Data sets" }}
      title={dataset.data?.name ?? "Data set"}
      description={dataset.data?.description}
      actions={
        dataset.data && dataset.data.latest_version > 0 ? (
          <ButtonLink href={`/training/new?dataset=${datasetId}`}>
            <Cpu /> Train a model
          </ButtonLink>
        ) : undefined
      }
    >
      <QueryView query={dataset}>
        {() => (
          <Tabs label="Data set" tabs={tabs} active={tab} onChange={setTab}>
            {tab === "files" ? <FilesTab datasetId={datasetId} /> : <ExamplesView datasetId={datasetId} />}
          </Tabs>
        )}
      </QueryView>
    </Page>
  );
}
