import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const MIN_PASSWORD = 12;
const KEY_LENGTH = 32;
// About 64 MB and a tenth of a second per guess.
const COST = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, COST, (error, key) => (error ? reject(error) : resolve(key))),
  );

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`;
}

// Checked when there is no account, so an unknown email takes as long as a wrong password.
const nobody = hashPassword(randomBytes(16).toString("hex"));

export async function verifyPassword(password: string, stored: string | null | undefined) {
  const [, salt, key] = (stored ?? (await nobody)).split("$");
  const actual = await derive(password, Buffer.from(salt, "base64"));
  return timingSafeEqual(actual, Buffer.from(key, "base64")) && Boolean(stored);
}
