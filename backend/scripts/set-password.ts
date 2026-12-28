// Sets or resets a password and unlocks the account. Usage: npm run set-password -- priya@northwind.example
// The password is read from NEW_PASSWORD, or a random one is printed once.
import { randomBytes } from "node:crypto";
import { endSessions } from "../src/auth";
import { closeDb, owner } from "../src/db";
import { hashPassword, MIN_PASSWORD } from "../src/password";

const email = process.argv[2] ?? "";
const password = process.env.NEW_PASSWORD || randomBytes(12).toString("base64url");
if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
const { rows } = await owner.query(
  "UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL WHERE lower(email) = lower($1) RETURNING id",
  [email, await hashPassword(password)],
);
if (!rows[0]) throw new Error(`No account with the email ${email}.`);
await endSessions(rows[0].id);
console.log(process.env.NEW_PASSWORD ? `Password set for ${email}` : `Password for ${email}: ${password}`);
await closeDb();
