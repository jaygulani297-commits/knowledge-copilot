import { readdir, readFile } from "node:fs/promises";
import { config } from "./config";
import { closeDb, owner } from "./db";

const folder = new URL("../sql/", import.meta.url);

export async function migrate() {
  const db = await owner.connect();
  try {
    // One migration run at a time, even with several servers starting together.
    await db.query("SELECT pg_advisory_lock(1)");
    const password = decodeURIComponent(new URL(config.appUrl).password);
    const role = await db.query("SELECT 1 FROM pg_roles WHERE rolname = 'kc_app'");
    if (!role.rowCount) {
      await db.query(`CREATE ROLE kc_app LOGIN PASSWORD ${db.escapeLiteral(password)}`);
    }
    await db.query("CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)");
    for (const name of (await readdir(folder)).sort()) {
      if ((await db.query("SELECT 1 FROM migrations WHERE name = $1", [name])).rowCount) continue;
      await db.query("BEGIN");
      try {
        await db.query(await readFile(new URL(name, folder), "utf8"));
        await db.query("INSERT INTO migrations VALUES ($1)", [name]);
        await db.query("COMMIT");
        console.log(`applied ${name}`);
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      }
    }
    await db.query("SELECT pg_advisory_unlock(1)");
  } finally {
    db.release();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  await migrate();
  await closeDb();
}
