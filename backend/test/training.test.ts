import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { bestQuote, unsupportedNumbers } from "../src/chat/check";
import { asCustomer, closeDb } from "../src/db";
import { checkGate, testQuestions } from "../src/eval/run";
import { migrate } from "../src/migrate";
import { checkPairs } from "../src/training/generate";

const signIn = async (id: string) => {
  const agent = request.agent(app);
  await agent.post("/api/session").send({ user_id: id }).expect(200);
  return agent;
};
type Agent = Awaited<ReturnType<typeof signIn>>;
let priya: Agent, rahul: Agent, elena: Agent;
let datasetId: string;
let jobId: string;

const start = (agent: Agent, key: string) =>
  agent.post("/api/training-jobs").set("Idempotency-Key", key)
    .send({ dataset_id: datasetId, dataset_version: 1, preset: "quick", settings: {} });

beforeAll(async () => {
  await migrate();
  [priya, rahul, elena] = await Promise.all(["u_priya", "u_rahul", "u_elena"].map(signIn));
  datasetId = (await priya.post("/api/datasets").send({ name: "Training set" }).expect(200)).body.id;
  await priya.post(`/api/datasets/${datasetId}/files`).field("access_group", "all_staff")
    .attach("files", Buffer.from("Monthly data is entered by the 7th working day."), "note.txt").expect(202);
});
afterAll(async () => {
  await closeDb();
});

describe("training jobs", () => {
  it("refuses a data set with almost no examples", async () => {
    const response = await start(priya, "too-few").expect(409);
    expect(response.body.error.code).toBe("too_few_examples");
  });

  it("queues one job even when the button is clicked twice", async () => {
    for (let i = 0; i < 5; i++) {
      await priya.post(`/api/datasets/${datasetId}/examples`)
        .send({ question: `When is item ${i} due?`, answer: "By the 7th working day." }).expect(200);
    }
    const first = await start(priya, "same-key").expect(200);
    const second = await start(priya, "same-key").expect(200);
    expect(second.body.id).toBe(first.body.id);
    expect(first.body.status).toBe("queued");
    jobId = first.body.id;
    expect((await priya.get("/api/training-jobs").expect(200)).body).toHaveLength(1);
  });

  it("keeps jobs away from members and other organisations", async () => {
    await rahul.get("/api/training-jobs").expect(403);
    await start(rahul, "member").expect(403);
    await elena.get(`/api/training-jobs/${jobId}`).expect(404);
    await elena.post(`/api/training-jobs/${jobId}/cancel`).expect(404);
    await start(elena, "other-customer").expect(404);
  });

  it("cancels, resumes and records both", async () => {
    expect((await priya.post(`/api/training-jobs/${jobId}/cancel`).expect(200)).body.status).toBe("cancelled");
    await priya.post(`/api/training-jobs/${jobId}/cancel`).expect(409);
    expect((await priya.post(`/api/training-jobs/${jobId}/resume`).expect(200)).body.status).toBe("queued");
    const actions = (await priya.get("/api/admin/activity").expect(200)).body.map((entry: { action: string }) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(["Started training", "Cancelled training", "Resumed training"]));
  });
});

describe("publishing", () => {
  const good = { correct: 80, supported: 80, not_found: 80, refusal: 80, leaks: 0 };
  const add = (id: string, scores: typeof good) =>
    asCustomer("org01", (db) =>
      db.query(
        `INSERT INTO model_versions (id, customer_id, name, base_model, dataset_name, dataset_version, scores, sha256, trained_by)
         VALUES ($1,'org01',$1,'base','set',1,$2,'x','Priya')`,
        [id, scores],
      ),
    );

  it("needs a reason for a worse version, never publishes a leak, and rolls back", async () => {
    await add("mv_good", good);
    await add("mv_worse", { ...good, correct: 60 });
    await add("mv_leaks", { ...good, leaks: 1 });
    await priya.post("/api/models/mv_good/publish").send({}).expect(200);
    expect((await priya.post("/api/models/mv_worse/publish").send({}).expect(409)).body.error.code).toBe("quality_gate");
    await priya.post("/api/models/mv_leaks/publish").send({ override_reason: "please" }).expect(409);
    await priya.post("/api/models/mv_worse/publish").send({ override_reason: "Newer data" }).expect(200);
    await priya.post("/api/models/mv_good/publish").send({}).expect(200);
    await priya.post("/api/models/mv_good/retire").expect(409);
    await priya.post("/api/models/mv_worse/retire").expect(200);
    await elena.post("/api/models/mv_good/publish").send({}).expect(404);
  });
});

describe("checks on model output", () => {
  const passage = "Invoices are filed monthly. Data is due by the 7th working day. Vendors reply by 31 May.";

  it("finds numbers the source does not contain", () => {
    expect(unsupportedNumbers("It is due on the 9th working day.", passage, "When is it due?")).toEqual(["9"]);
    expect(unsupportedNumbers("Spend of 1,200 units.", "1200 units", "")).toEqual([]);
  });

  it("quotes the passage word for word", () => {
    const quote = bestQuote({ text: passage } as never, "due by the 7th working day");
    expect(passage).toContain(quote);
    expect(quote).toContain("7th working day");
  });

  it("drops drafted examples with a wrong quote or number", () => {
    const reply = JSON.stringify([
      { question: "When is the monthly data due?", answer: "By the 7th working day.", quote: "Data is due by the 7th working day." },
      { question: "When do vendors have to reply?", answer: "Vendors reply by 30 June.", quote: "Vendors reply by 31 May." },
      { question: "Who files the invoices each month?", answer: "The site team files them.", quote: "The site team files invoices." },
    ]);
    expect(checkPairs(reply, passage)).toHaveLength(1);
    expect(checkPairs("not json", passage)).toEqual([]);
  });

  it("gates on leaks and on falling scores", () => {
    const scores = { correct: 50, supported: 50, not_found: 50, refusal: 50, leaks: 0 };
    expect(checkGate(scores, null).passed).toBe(true);
    expect(checkGate({ ...scores, leaks: 2 }, null).can_override).toBe(false);
  });

  it("reads all 44 test questions", async () => {
    const questions = await testQuestions("org01");
    expect(questions).toHaveLength(44);
    expect(questions.every((item) => item.question && item.status)).toBe(true);
  });
});
