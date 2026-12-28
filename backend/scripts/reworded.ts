// Scores the published Northwind model on data/test/reworded.csv: the same facts asked in
// other words. Kept apart from the 44 questions so their score stays comparable.
import { closeDb, owner } from "../src/db";
import { questionsFrom, runQuestions, score } from "../src/eval/run";

const model = (await owner.query("SELECT id, sha256 FROM model_versions WHERE is_default AND customer_id = 'org01'")).rows[0];
const results = await runQuestions("org01", model ?? null, await questionsFrom("reworded.csv"));
for (const item of results) console.log(item.correct ? "ok  " : "FAIL", item.id, item.question, "->", item.answer.slice(0, 100));
console.log(`correct ${results.filter((item) => item.correct).length} of ${results.length}`, JSON.stringify(score(results)));
await closeDb();
