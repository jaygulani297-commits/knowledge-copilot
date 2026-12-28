import { Router } from "express";
import { cookieOptions, endSessions, findUser, requireSession, SESSION_COOKIE, signSession } from "../auth";
import { config } from "../config";
import { asCustomer, logActivity, owner } from "../db";
import { HttpError, notFound, text, userOf } from "../http";
import { hashPassword, MIN_PASSWORD, verifyPassword } from "../password";

/**
 * Sign-in with email and password. With DEMO_LOGIN=true an account can also be chosen
 * without one, for local demos. An OIDC provider could replace this file, keeping auth.ts.
 */
export const session = Router();

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
// One message for every failure, so it does not show which addresses have accounts.
const refused = () =>
  new HttpError(401, "sign_in_failed",
    `Wrong email or password. After ${MAX_FAILURES} failures an account is locked for ${LOCK_MINUTES} minutes.`);

const demoOnly = () => {
  if (!config.demoLogin) throw notFound("address");
};

async function signInWithPassword(email: string, password: string) {
  const { rows } = await owner.query<{ id: string; password_hash: string | null; locked: boolean }>(
    "SELECT id, password_hash, coalesce(locked_until > now(), false) AS locked FROM users WHERE lower(email) = lower($1)",
    [email],
  );
  const account = rows[0];
  const correct = await verifyPassword(password, account?.password_hash);
  if (!account || account.locked) throw refused();
  if (!correct) {
    // Counted in one statement, so parallel guesses cannot slip past the limit.
    await owner.query(
      `UPDATE users SET
         failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END,
         locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
       WHERE id = $1`,
      [account.id, MAX_FAILURES, LOCK_MINUTES],
    );
    throw refused();
  }
  await owner.query("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1", [account.id]);
  return account.id;
}

session.get("/demo-users", async (_request, response) => {
  demoOnly();
  const ids = await owner.query<{ id: string }>("SELECT id FROM users ORDER BY customer_id, role, name");
  response.json(await Promise.all(ids.rows.map((row) => findUser(row.id))));
});

session.post("/session", async (request, response) => {
  const body = request.body ?? {};
  let id: string;
  if (body.user_id !== undefined) {
    demoOnly();
    id = text(body.user_id);
  } else {
    const password = typeof body.password === "string" ? body.password : "";
    if (!text(body.email) || !password || password.length > 200) throw refused();
    id = await signInWithPassword(text(body.email), password);
  }
  const user = await findUser(id);
  if (!user) throw refused();
  response.cookie(SESSION_COOKIE, await signSession(user.id), cookieOptions).json(user);
});

session.post("/session/password", requireSession, async (request, response) => {
  const user = userOf(response);
  const current = typeof request.body?.current === "string" ? request.body.current : "";
  const next = typeof request.body?.next === "string" ? request.body.next : "";
  if (next.length < MIN_PASSWORD || next.length > 200) {
    throw new HttpError(400, "weak_password", `Use between ${MIN_PASSWORD} and 200 characters.`);
  }
  // Goes through the same lock as sign-in, so a stolen session cannot guess the password.
  const { rows } = await owner.query<{ email: string }>("SELECT email FROM users WHERE id = $1", [user.id]);
  await signInWithPassword(rows[0].email, current.slice(0, 200)).catch(() => {
    throw new HttpError(400, "wrong_password", "The current password is not right.");
  });
  await owner.query("UPDATE users SET password_hash = $2 WHERE id = $1", [user.id, await hashPassword(next)]);
  await endSessions(user.id);
  await asCustomer(user.customer_id, (db) => logActivity(db, user, "Changed password", user.name));
  response.cookie(SESSION_COOKIE, await signSession(user.id), cookieOptions).status(204).end();
});

session.delete("/session", async (request, response) => {
  // Without a valid session there is nothing to end, and signing out still succeeds.
  await new Promise<void>((resolve) => {
    void Promise.resolve(requireSession(request, response, () => resolve())).catch(() => resolve());
  });
  if (response.locals.user) await endSessions(userOf(response).id);
  response.clearCookie(SESSION_COOKIE, { path: "/" }).status(204).end();
});

session.get("/me", requireSession, (_request, response) => {
  response.json(userOf(response));
});
