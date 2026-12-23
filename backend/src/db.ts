import { randomUUID } from "node:crypto";
import pg from "pg";
import { config } from "./config";

/** Bypasses row-level security. Only for sign-in, migrations, the queue and platform counts. */
export const owner = new pg.Pool({ connectionString: config.ownerUrl, max: 5 });
const app = new pg.Pool({ connectionString: config.appUrl, max: 20 });

export type Db = pg.PoolClient;

/** Runs `work` in one transaction that can only see this customer's rows (and the shared library). */
export async function asCustomer<T>(customerId: string, work: (db: Db) => Promise<T>) {
  const db = await app.connect();
  try {
    await db.query("BEGIN");
    // Local to the transaction, so a pooled connection never keeps another customer's id.
    await db.query("SELECT set_config('app.customer_id', $1, true)", [customerId]);
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

export const closeDb = () => Promise.all([owner.end(), app.end()]);

export const newId = (prefix: string) => `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;

export function logActivity(
  db: Db,
  user: { customer_id: string; name: string },
  action: string,
  target: string,
  detail: string | null = null,
) {
  return db.query(
    "INSERT INTO activity (id, customer_id, actor, action, target, detail) VALUES ($1,$2,$3,$4,$5,$6)",
    [newId("act"), user.customer_id, user.name, action, target, detail],
  );
}
