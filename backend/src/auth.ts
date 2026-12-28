import type { Request, RequestHandler } from "express";
import { jwtVerify, SignJWT } from "jose";
import type { User } from "@contract";
import { config } from "./config";
import { owner } from "./db";
import { HttpError } from "./http";

export const SESSION_COOKIE = "kc_session";
const HOURS = 8;

const versionOf = async (userId: string) =>
  (await owner.query<{ session_version: number }>("SELECT session_version FROM users WHERE id = $1", [userId]))
    .rows[0]?.session_version;

/** Makes every cookie issued to this account so far useless. */
export const endSessions = (userId: string) =>
  owner.query("UPDATE users SET session_version = session_version + 1 WHERE id = $1", [userId]);

export const signSession = async (userId: string) =>
  new SignJWT({ v: await versionOf(userId) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${HOURS}h`)
    .sign(config.jwtSecret);

export const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: config.secureCookies,
  path: "/",
  maxAge: HOURS * 3600 * 1000,
};

function readCookie(request: Request, name: string) {
  const pair = request.headers.cookie?.split(/;\s*/).find((item) => item.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

export async function findUser(id: string) {
  const result = await owner.query<User>(
    `SELECT u.id, u.name, u.title, u.role, u.customer_id, c.name AS customer_name, u.access_groups
       FROM users u JOIN customers c ON c.id = u.customer_id WHERE u.id = $1`,
    [id],
  );
  return result.rows[0];
}

const signedOut = () =>
  new HttpError(401, "unauthenticated", "Your session has ended. Sign in again.");

/** Role and access groups are read from the database each time, so changes apply at once. */
export const requireSession: RequestHandler = async (request, response, next) => {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) throw signedOut();
  const { payload } = await jwtVerify(token, config.jwtSecret, { algorithms: ["HS256"] }).catch(() => {
    throw signedOut();
  });
  const user = await findUser(String(payload.sub));
  if (!user || payload.v !== (await versionOf(user.id))) throw signedOut();
  response.locals.user = user;
  next();
};
