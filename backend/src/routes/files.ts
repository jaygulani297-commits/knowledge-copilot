import { rm } from "node:fs/promises";
import { Router } from "express";
import type { DeleteImpact, FilePage, User } from "@contract";
import { asCustomer, logActivity, newId, type Db } from "../db";
import { adminOf, notFound, param, userOf } from "../http";

export const files = Router();

/** Being an admin does not open a restricted file: only its access group does. */
async function openFile(db: Db, id: string, user: User) {
  const result = await db.query(
    `SELECT * FROM source_files WHERE id = $1 AND status = 'ready'
       AND customer_id IN ($2, 'shared') AND access_group = ANY($3)`,
    [id, user.customer_id, user.access_groups],
  );
  if (!result.rows[0]) throw notFound("file");
  return result.rows[0];
}

const pageNumber = (value: unknown) => Math.max(Math.trunc(Number(value)) || 1, 1);

files.get("/files/:id/content", async (request, response) => {
  const user = userOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db): Promise<FilePage> => {
      const file = await openFile(db, param(request, "id"), user);
      const page = Math.min(pageNumber(request.query.page), file.page_count);
      const blocks = await db.query(
        `SELECT section, row_no AS row, text, sheet FROM passages
          WHERE file_id = $1 AND page = $2 ORDER BY id LIMIT 2000`,
        [file.id, page],
      );
      return {
        file: {
          id: file.id,
          file_name: file.file_name,
          kind: file.kind,
          sha256: file.sha256,
          size_bytes: Number(file.size_bytes),
          page_count: file.page_count,
          access_group: file.access_group,
          used_for_training: file.used_for_training,
          uploaded_by: file.uploaded_by,
          uploaded_at: file.uploaded_at.toISOString(),
        },
        page,
        sheet: blocks.rows[0]?.sheet ?? null,
        blocks: blocks.rows.map(({ section, row, text }) => ({ section, row, text })),
      };
    }),
  );
});

/**
 * Opens a source at the cited place. A PDF opens as itself, except when something was
 * masked or withheld from it: then only the cleaned text view may be shown.
 */
files.get("/files/:id/view", async (request, response) => {
  const user = userOf(response);
  const file = await asCustomer(user.customer_id, (db) => openFile(db, param(request, "id"), user));
  const page = pageNumber(request.query.page);
  if (file.kind === "pdf" && file.warnings.length === 0) {
    response.redirect(`/api/files/${file.id}/raw#page=${page}`);
    return;
  }
  const row = Number(request.query.row) || null;
  response.redirect(`/files/${file.id}?page=${page}${row ? `&row=${row}` : ""}`);
});

files.get("/files/:id/raw", async (request, response) => {
  const user = userOf(response);
  const file = await asCustomer(user.customer_id, (db) => openFile(db, param(request, "id"), user));
  if (file.kind !== "pdf" || file.warnings.length > 0) throw notFound("file");
  response.type("application/pdf");
  response.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`);
  response.sendFile(file.storage_path, { dotfiles: "allow" });
});

/** Deleting needs the admin role only, so an admin can remove a file they cannot read. */
async function ownedFile(db: Db, id: string, user: User) {
  const result = await db.query("SELECT * FROM source_files WHERE id = $1 AND customer_id = $2", [
    id,
    user.customer_id,
  ]);
  if (!result.rows[0]) throw notFound("file");
  return result.rows[0];
}

files.get("/files/:id/delete-impact", async (request, response) => {
  const user = adminOf(response);
  response.json(
    await asCustomer(user.customer_id, async (db): Promise<DeleteImpact> => {
      const file = await ownedFile(db, param(request, "id"), user);
      const count = await db.query("SELECT count(*)::int AS n FROM training_examples WHERE file_id = $1", [
        file.id,
      ]);
      const models = await db.query(
        `SELECT id, name, is_default FROM model_versions
          WHERE $1 = ANY(file_ids) AND customer_id = $2 AND blocked_reason IS NULL`,
        [file.id, user.customer_id],
      );
      const jobs = await db.query(
        "SELECT name FROM training_jobs WHERE $1 = ANY(file_ids) AND status IN ('queued', 'running', 'evaluating')",
        [file.id],
      );
      return {
        file_name: file.file_name,
        examples: count.rows[0].n,
        model_versions: models.rows,
        running_jobs: jobs.rows.map((row) => row.name),
      };
    }),
  );
});

files.delete("/files/:id", async (request, response) => {
  const user = adminOf(response);
  const path = await asCustomer(user.customer_id, async (db) => {
    const file = await ownedFile(db, param(request, "id"), user);
    const history = await db.query(
      "SELECT version, file_ids FROM dataset_versions WHERE dataset_id = $1 ORDER BY version DESC LIMIT 1",
      [file.dataset_id],
    );
    // Older versions forget the file too, and the newest state gets its own version number.
    await db.query(
      "UPDATE dataset_versions SET file_ids = array_remove(file_ids, $1) WHERE dataset_id = $2",
      [file.id, file.dataset_id],
    );
    if (history.rows[0]) {
      await db.query(
        `INSERT INTO dataset_versions (id, customer_id, dataset_id, version, file_ids, created_by)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [newId("dv"), user.customer_id, file.dataset_id, history.rows[0].version + 1,
          history.rows[0].file_ids.filter((id: string) => id !== file.id), user.name],
      );
    }
    // Old answers may quote the file, so their text, quotes and traces go as well.
    const gone = "This answer used a file that has since been deleted.";
    const redacted = await db.query(
      `UPDATE messages SET content = $1, sources = '[]', helper_calls = '[]', status = 'not_found', trace = NULL
        WHERE sources @> $2::jsonb RETURNING id`,
      [gone, JSON.stringify([{ file_id: file.id }])],
    );
    await db.query("UPDATE feedback SET answer = $1, reason = '' WHERE message_id = ANY($2)", [
      gone,
      redacted.rows.map((row) => row.id),
    ]);
    // A model that learned from the file may repeat it, so it can never be published again.
    await db.query(
      `UPDATE model_versions SET status = 'retired', is_default = false,
         blocked_reason = 'Trained on a file that has since been deleted.'
       WHERE $1 = ANY(file_ids) AND customer_id = $2`,
      [file.id, user.customer_id],
    );
    await db.query(
      `UPDATE training_jobs SET cancel_requested = true,
         status = CASE WHEN status = 'queued' THEN 'cancelled' ELSE status END
       WHERE $1 = ANY(file_ids) AND status IN ('queued', 'running', 'evaluating')`,
      [file.id],
    );
    // Passages and examples go with the file through ON DELETE CASCADE.
    await db.query("DELETE FROM source_files WHERE id = $1", [file.id]);
    await logActivity(db, user, "Deleted a file", file.file_name);
    return file.storage_path as string;
  });
  await rm(path, { force: true });
  response.status(204).end();
});
