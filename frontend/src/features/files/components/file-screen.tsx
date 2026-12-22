"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Page } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { QueryView } from "@/components/ui/states";
import { accessGroupLabel, shortHash } from "@/lib/format";
import { useFilePage } from "../api";
import { PageText } from "./page-text";

export function FileScreen({ fileId, page, row }: { fileId: string; page: number; row: number | null }) {
  const query = useFilePage(fileId, page);
  return (
    <Page
      title={query.data?.file.file_name ?? "Source file"}
      description="The text the assistant can use. Personal data is masked."
    >
      <QueryView query={query}>
        {(data) => (
          <Panel
            title={data.sheet ?? `Page ${data.page} of ${data.file.page_count}`}
            description={`Checksum ${shortHash(data.file.sha256)}`}
            actions={
              <div className="flex items-center gap-2">
                <Badge tone={data.file.access_group === "finance" ? "warn" : "neutral"}>
                  {accessGroupLabel[data.file.access_group]}
                </Badge>
                {data.page > 1 && (
                  <ButtonLink variant="secondary" size="sm" href={`/files/${fileId}?page=${data.page - 1}`}>
                    <ChevronLeft /> Previous
                  </ButtonLink>
                )}
                {data.page < data.file.page_count && (
                  <ButtonLink variant="secondary" size="sm" href={`/files/${fileId}?page=${data.page + 1}`}>
                    Next <ChevronRight />
                  </ButtonLink>
                )}
              </div>
            }
          >
            <PageText page={data} row={row} />
          </Panel>
        )}
      </QueryView>
    </Page>
  );
}
