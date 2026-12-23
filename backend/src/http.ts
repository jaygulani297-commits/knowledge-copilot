import type { Request, Response } from "express";
import type { User } from "@contract";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Also used when a record belongs to someone else, so its existence is not revealed. */
export const notFound = (what: string) =>
  new HttpError(404, "not_found", `This ${what} does not exist or you do not have access to it.`);

export const userOf = (response: Response) => response.locals.user as User;

export function adminOf(response: Response) {
  const user = userOf(response);
  if (user.role === "member") {
    throw new HttpError(403, "forbidden", "Only an admin can do this. Ask your ESG admin for access.");
  }
  return user;
}

/** Path parameters are always single strings on these routes. */
export const param = (request: Request, name: string) => String(request.params[name]);

export const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function limited(value: unknown, field: string, max: number) {
  const result = text(value);
  if (result.length > max) {
    throw new HttpError(400, "too_long", `Keep the ${field} under ${max} characters.`);
  }
  return result;
}
