import { rm } from "node:fs/promises";
import pg from "pg";

export default async function setup() {
  const admin = new pg.Client({ connectionString: "postgres://kc_owner:dev_owner_password@localhost:5433/kc" });
  await admin.connect();
  await admin.query("DROP DATABASE IF EXISTS kc_test WITH (FORCE)");
  await admin.query("CREATE DATABASE kc_test");
  await admin.end();
  await rm("./storage/test", { recursive: true, force: true });
}
