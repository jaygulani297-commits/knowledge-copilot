// Runs the test questions on the untrained base model and a model version, and saves the result.
// Needs the model server. Usage: npm run evaluate [model_version_id]
import { writeFile } from "node:fs/promises";
import { closeDb, owner } from "../src/db";
import { compare, score } from "../src/eval/run";

const id = process.argv[2] ?? "shared-v1";
const model = (await owner.query("SELECT * FROM model_versions WHERE id = $1", [id])).rows[0];
if (!model) throw new Error(`No model version ${id}. Run npm run seed first.`);
const { runs, ...comparison } = await compare(model.customer_id, { adapter: { id, sha256: model.sha256 }, name: model.name }, null);
await owner.query("UPDATE model_versions SET scores = $2, comparison = $3 WHERE id = $1", [
  id, score(runs.at(-1)!.results), JSON.stringify(comparison),
]);
await writeFile(new URL(`../../data/test/results-${id}.json`, import.meta.url), JSON.stringify({ ...comparison, runs }, null, 2));
for (const column of comparison.columns) console.log(column.label.padEnd(16), JSON.stringify(column.scores));
for (const item of runs.at(-1)!.results.filter((result) => !result.correct)) {
  console.log(`FAIL ${item.id} [${item.status}, wanted ${item.expected_status}] ${item.answer.slice(0, 140)}`);
}
await closeDb();
