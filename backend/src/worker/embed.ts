import { embed } from "../chat/model";
import { config } from "../config";
import { owner } from "../db";

/**
 * Fills in vectors for passages that have none: new uploads, and files read before search by
 * meaning existed. Spreadsheet rows are looked up by column, so they are left out.
 * Returns false when there was nothing to do.
 */
export async function embedPassages(batch = 32) {
  if (!config.modelUrl) return false;
  const { rows } = await owner.query<{ id: string; text: string }>(
    `SELECT id, coalesce(section || '. ', '') || text AS text FROM passages
      WHERE embedding IS NULL AND row_no IS NULL ORDER BY id DESC LIMIT $1`,
    [batch],
  );
  if (!rows.length) return false;
  const vectors = await embed(rows.map((row) => row.text), "passage");
  await owner.query(
    `UPDATE passages p SET embedding = v.vector::vector
       FROM unnest($1::bigint[], $2::text[]) AS v(id, vector) WHERE p.id = v.id`,
    [rows.map((row) => row.id), vectors],
  );
  return true;
}
