// Loads the shared library, the demo organisation's files and the shared model trained on Kaggle.
// Safe to run again. Usage: npm run seed
import { copyFile, mkdir, readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { AccessGroup, User } from "@contract";
import { config } from "../src/config";
import { hashPassword, MIN_PASSWORD } from "../src/password";
import { asCustomer, closeDb, owner } from "../src/db";
import { migrate } from "../src/migrate";
import { storeUpload } from "../src/routes/datasets";
import { BASE_MODEL, SHARED_MODEL } from "../src/training/common";
import { runOneJob } from "../src/worker/ingest";

const root = new URL("../../data/", import.meta.url);

async function library(customerId: string, userName: string, name: string, folder: string, groups: Partial<Record<AccessGroup, string[]>>) {
  const user = { customer_id: customerId, name: userName } as User;
  const datasetId = `ds_${customerId}_library`;
  await asCustomer(customerId, (db) =>
    db.query("INSERT INTO datasets (id, customer_id, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [datasetId, customerId, name]),
  );
  await mkdir(join(config.storageDir, "tmp"), { recursive: true });
  for (const [access, names] of Object.entries(groups)) {
    const files = [];
    for (const [i, fileName] of names.entries()) {
      const path = join(config.storageDir, "tmp", `seed-${customerId}-${access}-${i}`);
      const source = new URL(`${folder}/${fileName}`, root);
      await copyFile(source, path);
      files.push({ path, originalname: Buffer.from(fileName).toString("latin1"), size: (await readFile(source)).length });
    }
    if (files.length) await storeUpload(user, datasetId, files as Express.Multer.File[], access as AccessGroup);
  }
  return datasetId;
}

await migrate();

// Accounts without a password get SEED_PASSWORD. One already set is never overwritten.
const seedPassword = process.env.SEED_PASSWORD ?? "";
if (seedPassword.length >= MIN_PASSWORD) {
  const { rows } = await owner.query("SELECT id FROM users WHERE password_hash IS NULL");
  for (const row of rows) {
    await owner.query("UPDATE users SET password_hash = $2 WHERE id = $1", [row.id, await hashPassword(seedPassword)]);
  }
  if (rows.length) console.log(`Password set for ${rows.length} accounts from SEED_PASSWORD`);
} else {
  console.log(`No SEED_PASSWORD of ${MIN_PASSWORD}+ characters. Set one with: npm run set-password -- <email>`);
}

// Files over the upload limit are left out of the chat library (see KNOWLEDGE_BASE.md).
const publicFiles: string[] = [];
for (const name of await readdir(new URL("public", root)).catch(() => [] as string[])) {
  if (/\.(pdf|xlsx|docx|csv)$/.test(name) && (await stat(new URL(`public/${name}`, root))).size <= 25 * 1024 * 1024) publicFiles.push(name);
}
if (!publicFiles.length) console.log("No public documents in data/public. See data/public/sources.json.");
await library("shared", "Platform team", "Public ESG library", "public", { all_staff: publicFiles });
const datasetId = await library("org01", "Priya", "Northwind ESG library", "starter", {
  all_staff: ["ESG_Data_Collection_SOP.pdf", "Emission_Factor_Selection_Policy.pdf", "Facility_Onboarding_Guide.docx",
    "Vendor_Guidelines.pdf", "Facility_Data_FY2025-26.xlsx", "emission_factors.csv"],
  finance: ["Finance_Carbon_Budget_Memo.docx"],
});
console.log("Reading files");
while (await runOneJob());

// The pairs the Kaggle generator wrote from Northwind's own files.
const read = async (path: string) =>
  (await readFile(new URL(path, root), "utf8").catch(() => "")).split("\n").filter(Boolean).map((line) => JSON.parse(line));
const own = new Set((await read("training/corpus/northwind.jsonl")).map((chunk) => chunk.id));
let added = 0;
for (const [i, pair] of (await read("training/generated/pairs.jsonl")).filter((pair) => own.has(pair.chunk_id)).entries()) {
  const result = await asCustomer("org01", (db) =>
    db.query(
      `INSERT INTO training_examples (id, customer_id, dataset_id, file_id, question, answer, source_file,
         location, quote, origin, status, split)
       SELECT $1,'org01',$2, f.id, $3,$4,$5,$6,$7,'generated','pending','train'
         FROM source_files f WHERE f.dataset_id = $2 AND f.file_name = $5 AND f.used_for_training
       ON CONFLICT (id) DO NOTHING`,
      [`ex_seed_${i}`, datasetId, pair.question, pair.answer, pair.source_file, `Page ${pair.page}`, pair.quote],
    ),
  );
  added += result.rowCount ?? 0;
}
console.log(`${added} Northwind examples added`);

// The shared model was trained on Kaggle. Its record comes from that run's report.
const report = await readFile(join(config.modelsDir, SHARED_MODEL, "report.json"), "utf8").then(JSON.parse, () => null);
if (!report) {
  console.log("No trained model in data/models/shared-v2. See TRAINING.md.");
} else {
  // The saved result of the 44 test questions, so the registry shows real scores.
  const tested = await readFile(new URL("test/results-shared-v2.json", root), "utf8").then(JSON.parse, () => null);
  await owner.query(
    `INSERT INTO model_versions (id, customer_id, name, base_model, dataset_name, dataset_version, job_id,
       status, is_default, scores, sha256, trained_by, published_at)
     VALUES ($1,'shared','esg-shared-v2',$2,'Public ESG library',1,'job_shared_v2','published',true,$3,$4,'Platform team',now())
     ON CONFLICT (id) DO NOTHING`,
    [SHARED_MODEL, BASE_MODEL, tested?.columns.at(-1).scores ?? { correct: 0, supported: 0, not_found: 0, refusal: 0, leaks: 0 }, report.adapter_sha256],
  );
  const losses = (report.loss as { step: number; loss?: number; eval_loss?: number }[]).filter((item) => item.step);
  let evaluation: number | null = null;
  const points = losses.flatMap((item) => {
    if (item.eval_loss !== undefined) evaluation = item.eval_loss;
    if (item.loss === undefined) return [];
    const point = { step: item.step, train_loss: item.loss, eval_loss: evaluation };
    evaluation = null;
    return [point];
  });
  await owner.query(
    `INSERT INTO training_jobs (id, customer_id, name, dataset_id, dataset_name, dataset_version, base_model, preset,
       settings, status, progress, gpu, code_version, cost_usd, created_by, started_at, finished_at, total_steps,
       loss, logs, model_version_id, idempotency_key)
     VALUES ('job_shared_v2','shared','esg-shared-v2','ds_shared_library','Public ESG library',1,$1,'standard',
       $2,'completed',100,$3,'7cebbac plus 2-epoch best-checkpoint setting',0,'Platform team',
       now() - make_interval(mins => $4), now(), $5, $6, $7, $8, 'seed:shared-v2')
     ON CONFLICT (id) DO NOTHING`,
    [BASE_MODEL, report.settings, `Kaggle ${report.gpu}`, Math.round(report.training_minutes),
      points.at(-1)?.step ?? 0, JSON.stringify(points),
      JSON.stringify([{ at: new Date().toISOString(), message: `Imported from the Kaggle run: ${report.train_examples} training rows, ${report.training_minutes} minutes, free GPU` }]),
      SHARED_MODEL],
  );
  console.log("Shared model registered");
}
await closeDb();
