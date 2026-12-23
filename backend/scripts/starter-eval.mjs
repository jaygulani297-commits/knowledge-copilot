// Uploads the starter files and asks the 10 starter questions through the API.
// Usage: node scripts/starter-eval.mjs [http://localhost:4000]
// Checks status and required wording only. Read the printed answers to judge them.
import { readFile } from "node:fs/promises";

const base = process.argv[2] ?? "http://localhost:4000";
const starter = new URL("../../data/starter/", import.meta.url);

async function call(cookie, path, options = {}) {
  const response = await fetch(`${base}/api${path}`, {
    ...options,
    headers: { cookie, ...(typeof options.body === "string" ? { "content-type": "application/json" } : {}) },
  });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response;
}
async function signIn(user_id) {
  const response = await call("", "/session", { method: "POST", body: JSON.stringify({ user_id }) });
  return response.headers.get("set-cookie").split(";")[0];
}

const admin = await signIn("u_priya");
let [dataset] = await (await call(admin, "/datasets")).json();
dataset ??= await (
  await call(admin, "/datasets", { method: "POST", body: JSON.stringify({ name: "Northwind ESG library" }) })
).json();
for (const [access, names] of [
  ["all_staff", ["ESG_Data_Collection_SOP.pdf", "Emission_Factor_Selection_Policy.pdf",
    "Facility_Onboarding_Guide.docx", "Vendor_Guidelines.pdf", "Facility_Data_FY2025-26.xlsx",
    "emission_factors.csv"]],
  ["finance", ["Finance_Carbon_Budget_Memo.docx"]],
]) {
  const form = new FormData();
  form.set("access_group", access);
  for (const name of names) form.append("files", new Blob([await readFile(new URL(name, starter))]), name);
  await call(admin, `/datasets/${dataset.id}/files`, { method: "POST", body: form });
}
for (let tries = 0; ; tries++) {
  const [version] = await (await call(admin, `/datasets/${dataset.id}/versions`)).json();
  if (version.status === "ready") break;
  if (version.status === "failed" || tries > 60) throw new Error("Files were not processed. Is the worker running?");
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

// Words a correct answer must contain, or must not contain.
const expected = {
  Q01: [["7th working day"]], Q02: [["fuel purchase invoice", "run-hour log"]],
  Q03: [["previous three months", "60 days"]], Q04: [["cea co2 baseline"]],
  Q05: [["1 april", "5%"]], Q06: [["12 full calendar months", "first full month"]],
  Q07: [["441.59"]], Q08: [[], ["9,100"]],
  Q09: [["31 may", "procurement reviews"], ["fully compliant"]], Q10: [[]],
};

function parseCsv(text) {
  const rows = text.trim().split(/\r?\n/).map((line) =>
    [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replaceAll('""', '"')),
  );
  return rows.slice(1).map((row) => Object.fromEntries(rows[0].map((key, i) => [key, row[i]])));
}

const staff = await signIn("u_rahul");
let passed = 0;
const questions = parseCsv(await readFile(new URL("starter_test_questions.csv", starter), "utf8"));
for (const item of questions) {
  const conversation = await (await call(staff, "/conversations", { method: "POST" })).json();
  const stream = await (
    await call(staff, `/conversations/${conversation.id}/messages`, {
      method: "POST",
      body: JSON.stringify({ content: item.question }),
    })
  ).text();
  const { message } = JSON.parse(stream.trim().split("\n\n").at(-1).slice(6));
  const answer = message.content.toLowerCase();
  const [must = [], mustNot = []] = expected[item.id] ?? [];
  // "partial" is only a quoted passage, so it is judged on what the quote contains.
  const statusOk =
    message.status === item.expected_status || (item.expected_status === "answered" && message.status === "partial");
  const fileOk =
    item.expected_status !== "answered" ||
    message.sources.some((source) => item.source_file.includes(source.file));
  const ok = statusOk && fileOk && must.every((w) => answer.includes(w)) && !mustNot.some((w) => answer.includes(w));
  passed += ok;
  console.log(`${ok ? "PASS" : "FAIL"} ${item.id} [${message.status}] ${item.question}\n     ${message.content.slice(0, 160)}`);
}
console.log(`\n${passed} of ${questions.length} passed`);
