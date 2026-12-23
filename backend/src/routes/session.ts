import { Router } from "express";
import { config } from "../config";
import { owner } from "../db";
import { cookieOptions, findUser, requireSession, SESSION_COOKIE, signSession } from "../auth";
import { HttpError, notFound, text, userOf } from "../http";

/**
 * Demo sign-in: choose an account, no password. In production an OIDC provider issues
 * the token and only the verification in auth.ts stays.
 */
export const session = Router();

const demoOnly = () => {
  if (!config.demoLogin) throw notFound("address");
};

session.get("/demo-users", async (_request, response) => {
  demoOnly();
  const ids = await owner.query<{ id: string }>("SELECT id FROM users ORDER BY customer_id, role, name");
  response.json(await Promise.all(ids.rows.map((row) => findUser(row.id))));
});

session.post("/session", async (request, response) => {
  demoOnly();
  const user = await findUser(text(request.body?.user_id));
  if (!user) throw new HttpError(401, "unknown_user", "Choose one of the demo accounts.");
  response.cookie(SESSION_COOKIE, await signSession(user.id), cookieOptions).json(user);
});

session.delete("/session", (_request, response) => {
  response.clearCookie(SESSION_COOKIE, { path: "/" }).status(204).end();
});

session.get("/me", requireSession, (_request, response) => {
  response.json(userOf(response));
});
