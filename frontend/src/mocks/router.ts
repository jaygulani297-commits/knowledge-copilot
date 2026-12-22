import { NextResponse } from "next/server";
import type { ApiErrorBody, User } from "@/types/api";
import { store, type Store } from "./store";

export const SESSION_COOKIE = "kc_demo_session";

export interface Context {
  request: Request;
  params: Record<string, string>;
  query: URLSearchParams;
  user: User;
  store: Store;
  requestId: string;
}

type Handler = (context: Context) => unknown;

export interface Route {
  method: string;
  path: string;
  handler: Handler;
  isPublic?: boolean;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Also used when a record belongs to another customer, so its existence is not revealed. */
export const notFound = (what: string) =>
  new HttpError(404, "not_found", `This ${what} does not exist or you do not have access to it.`);

export function requireAdmin(user: User) {
  if (user.role === "member") {
    throw new HttpError(403, "forbidden", "Only an admin can do this. Ask your ESG admin for access.");
  }
}

export function requirePlatformAdmin(user: User) {
  if (user.role !== "platform_admin") {
    throw new HttpError(403, "forbidden", "Only the platform team can see this.");
  }
}

function match(pattern: string, path: string) {
  const expected = pattern.split("/");
  const actual = path.split("/");
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (const [index, part] of expected.entries()) {
    if (part.startsWith(":")) params[part.slice(1)] = decodeURIComponent(actual[index]);
    else if (part !== actual[index]) return null;
  }
  return params;
}

function errorResponse(status: number, code: string, message: string, request_id: string) {
  return NextResponse.json<ApiErrorBody>({ error: { code, message, request_id } }, { status });
}

export async function dispatch(routes: Route[], request: Request, sessionUserId?: string) {
  const requestId = `req_${crypto.randomUUID().slice(0, 8)}`;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, "");

  for (const route of routes) {
    const params = route.method === request.method ? match(route.path, path) : null;
    if (!params) continue;

    const user = store.users.find((item) => item.id === sessionUserId);
    if (!user && !route.isPublic) {
      return errorResponse(401, "unauthenticated", "Your session has ended. Sign in again.", requestId);
    }
    try {
      const result = await route.handler({
        request,
        params,
        query: url.searchParams,
        user: user as User,
        store,
        requestId,
      });
      if (result instanceof Response) return result;
      return result === undefined ? new Response(null, { status: 204 }) : NextResponse.json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        return errorResponse(error.status, error.code, error.message, requestId);
      }
      console.error(requestId, error);
      return errorResponse(500, "internal", "Something went wrong on the server. Try again.", requestId);
    }
  }
  return errorResponse(404, "not_found", "This address does not exist.", requestId);
}
