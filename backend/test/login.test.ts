import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { config } from "../src/config";
import { asCustomer, closeDb, owner } from "../src/db";
import { migrate } from "../src/migrate";
import { hashPassword } from "../src/password";

const email = "rahul@northwind.example";
const password = "a-long-test-password";
const signIn = (agent: ReturnType<typeof request.agent>, body: object) => agent.post("/api/session").send(body);

beforeAll(async () => {
  await migrate();
  await owner.query("UPDATE users SET password_hash = $1 WHERE email = $2", [await hashPassword(password), email]);
});
afterAll(async () => {
  config.demoLogin = true;
  await owner.query("UPDATE users SET failed_logins = 0, locked_until = NULL, password_hash = NULL WHERE email = $1", [email]);
  await closeDb();
});

describe("password sign-in", () => {
  it("accepts the right password, whatever the case of the email", async () => {
    const agent = request.agent(app);
    const response = await signIn(agent, { email: email.toUpperCase(), password }).expect(200);
    expect(response.body.name).toBe("Rahul");
    expect(response.body.password_hash).toBeUndefined();
    await agent.get("/api/me").expect(200);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await signIn(request.agent(app), { email, password: "not-the-password" }).expect(401);
    const unknown = await signIn(request.agent(app), { email: "nobody@northwind.example", password }).expect(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it("refuses password-free sign-in when demo accounts are off", async () => {
    config.demoLogin = false;
    await signIn(request.agent(app), { user_id: "u_priya" }).expect(404);
    await request(app).get("/api/demo-users").expect(404);
    config.demoLogin = true;
  });

  it("ends the session on the server at sign-out, not only in the browser", async () => {
    const response = await signIn(request.agent(app), { email, password }).expect(200);
    const cookie = response.headers["set-cookie"][0].split(";")[0];
    await request(app).get("/api/me").set("Cookie", cookie).expect(200);
    await request(app).delete("/api/session").set("Cookie", cookie).expect(204);
    await request(app).get("/api/me").set("Cookie", cookie).expect(401);
  });

  it("changes the password and signs other devices out", async () => {
    const [here, elsewhere] = [request.agent(app), request.agent(app)];
    await signIn(here, { email, password }).expect(200);
    await signIn(elsewhere, { email, password }).expect(200);
    await here.post("/api/session/password").send({ current: "wrong-current", next: "another-long-password" }).expect(400);
    await here.post("/api/session/password").send({ current: password, next: "short" }).expect(400);
    await here.post("/api/session/password").send({ current: password, next: "another-long-password" }).expect(204);
    await here.get("/api/me").expect(200);
    await elsewhere.get("/api/me").expect(401);
    await signIn(request.agent(app), { email, password }).expect(401);
    await signIn(request.agent(app), { email, password: "another-long-password" }).expect(200);
  });

  it("locks the account after five failures, even for the right password", async () => {
    await owner.query("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE email = $1", [email]);
    for (let i = 0; i < 5; i++) await signIn(request.agent(app), { email, password: `guess-number-${i}` }).expect(401);
    await signIn(request.agent(app), { email, password: "another-long-password" }).expect(401);
  });

  it("keeps password hashes away from the role that serves customer requests", async () => {
    await expect(asCustomer("org01", (db) => db.query("SELECT password_hash FROM users"))).rejects.toThrow(/permission denied/);
  });
});
