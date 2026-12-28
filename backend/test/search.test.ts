import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { User } from "@contract";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerQuestion } from "../src/chat/answer";
import { searchText } from "../src/chat/search";
import { config } from "../src/config";
import { asCustomer, closeDb, owner } from "../src/db";
import { migrate } from "../src/migrate";
import { embedPassages } from "../src/worker/embed";

// Stands in for the embedding model: texts about the same subject get the same direction.
const subjects = [/rail|train journey|business trip/i, /borewell|meter reading/i];
const vectorOf = (text: string) => {
  const vector = new Array(384).fill(0);
  const subject = subjects.findIndex((pattern) => pattern.test(text));
  vector[subject < 0 ? 383 : subject] = 1;
  return vector;
};
const stub = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ vectors: (JSON.parse(body).texts as string[]).map(vectorOf) }));
  });
});

const user = (customer_id: string) =>
  ({ id: "tester", customer_id, access_groups: ["all_staff"], role: "member" }) as User;
const ask = (customer: string, question: string) =>
  asCustomer(customer, (db) => answerQuestion(db, user(customer), question, ""));
const search = (customer: string, question: string) =>
  asCustomer(customer, (db) => searchText(db, user(customer), question));

beforeAll(async () => {
  await migrate();
  await owner.query("INSERT INTO customers VALUES ('srch_a','A'), ('srch_b','B') ON CONFLICT DO NOTHING");
  for (const [customer, text] of [["srch_a", "Short journeys must be made by rail."], ["srch_b", "Read the borewell gauge."]]) {
    await owner.query("INSERT INTO datasets (id, customer_id, name) VALUES ($1,$2,'Search')", [`ds_${customer}`, customer]);
    await owner.query(
      `INSERT INTO source_files (id, customer_id, dataset_id, file_name, kind, sha256, size_bytes,
         access_group, used_for_training, storage_path, uploaded_by, status)
       VALUES ($1,$2,$3,'policy.txt','txt',$1,1,'all_staff',true,'-','tester','ready')`,
      [`file_${customer}`, customer, `ds_${customer}`],
    );
    await owner.query("INSERT INTO passages (customer_id, file_id, page, text) VALUES ($1,$2,1,$3)",
      [customer, `file_${customer}`, text]);
  }
  // A public passage about the same subject, to check which comes first.
  await owner.query("INSERT INTO datasets (id, customer_id, name) VALUES ('ds_srch_s','shared','Search')");
  await owner.query(
    `INSERT INTO source_files (id, customer_id, dataset_id, file_name, kind, sha256, size_bytes,
       access_group, used_for_training, storage_path, uploaded_by, status)
     VALUES ('file_srch_s','shared','ds_srch_s','public.txt','txt','file_srch_s',1,'all_staff',true,'-','tester','ready')`,
  );
  await owner.query("INSERT INTO passages (customer_id, file_id, page, text) VALUES ('shared','file_srch_s',1,$1)",
    ["Rail travel emits less than a flight on a business trip."]);
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
  config.modelUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`;
  while (await embedPassages());
});
afterAll(async () => {
  config.modelUrl = "";
  stub.close();
  await closeDb();
});

describe("search by meaning", () => {
  it("finds a passage that shares no words with the question", async () => {
    const [best] = await search("srch_a", "Which business trips go by train?");
    expect(best.text).toContain("by rail");
  });

  it("puts the organisation's own file ahead of an equally close public one", async () => {
    const [best] = await search("srch_a", "Which business trips go by train?");
    expect(best.file_name).toBe("policy.txt");
  });

  it("never returns another customer's passage, however similar", async () => {
    const found = await search("srch_a", "When is the meter reading taken?");
    expect(found.map((item) => item.text).join(" ")).not.toContain("borewell");
  });

  it("does not refuse a question the files can answer, and still refuses an unrelated one", async () => {
    expect((await ask("srch_a", "Who books a business trip?")).status).not.toBe("declined");
    expect((await ask("srch_a", "Who won the football match?")).status).toBe("declined");
  });

  it("carries on with word search when the model server is away", async () => {
    const url = config.modelUrl;
    config.modelUrl = "http://127.0.0.1:1";
    const [best] = await search("srch_a", "Which journeys must be made by rail?");
    config.modelUrl = url;
    expect(best.text).toContain("by rail");
  });
});
