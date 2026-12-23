import type { RequestHandler } from "express";
import { HttpError, userOf } from "./http";

/**
 * Fixed one-minute windows held in memory. This is per server process: with several
 * API servers the counters move to Redis (see SCALING.md).
 */
export function rateLimit(perUser: number, perCustomer: number): RequestHandler {
  const hits = new Map<string, number>();
  let window = 0;
  return (_request, response, next) => {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== window) {
      window = now;
      hits.clear();
    }
    const user = userOf(response);
    for (const [key, max] of [
      [`u:${user.id}`, perUser],
      [`c:${user.customer_id}`, perCustomer],
    ] as const) {
      const count = (hits.get(key) ?? 0) + 1;
      if (count > max) {
        response.setHeader("Retry-After", "60");
        throw new HttpError(429, "rate_limit", "Too many requests. Wait a minute and try again.");
      }
      hits.set(key, count);
    }
    next();
  };
}
