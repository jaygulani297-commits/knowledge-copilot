import { NextResponse } from "next/server";
import type { FilePage, User } from "@/types/api";
import { visibleTo } from "../answer-engine";
import { notFound, type Route } from "../router";
import { store } from "../store";
import { toPublicFile } from "./datasets";

/** Being an admin does not open a restricted file: only its access group does. */
function openFile(id: string, user: User) {
  const visible = visibleTo(user, store);
  const file = visible.files.find((item) => item.id === id);
  if (!file) throw notFound("file");
  return { file, passages: visible.passages.filter((item) => item.file_id === id) };
}

export const fileRoutes: Route[] = [
  {
    method: "GET",
    path: "/files/:id/content",
    handler: ({ params, query, user }): FilePage => {
      const { file, passages } = openFile(params.id, user);
      const page = Math.min(Math.max(Number(query.get("page")) || 1, 1), file.page_count);
      const onPage = passages.filter((item) => item.page === page);
      return {
        file: toPublicFile(file),
        page,
        sheet: onPage[0]?.sheet ?? null,
        blocks: onPage.map(({ section, row, text }) => ({ section, row, text })),
      };
    },
  },
  {
    // The backend will return the document itself. The demo opens the text view.
    method: "GET",
    path: "/files/:id/view",
    handler: ({ params, query, request, user }) => {
      openFile(params.id, user);
      const url = new URL(`/files/${encodeURIComponent(params.id)}`, request.url);
      url.search = query.toString();
      return NextResponse.redirect(url);
    },
  },
];
