import { cookies } from "next/headers";
import { dispatch, SESSION_COOKIE } from "@/mocks/router";
import { routes } from "@/mocks/routes";

/** Demo API. When BACKEND_URL is set, next.config.ts sends /api to Express before this runs. */
async function handle(request: Request) {
  const enabled = process.env.NODE_ENV !== "production" || process.env.ENABLE_MOCK_API === "true";
  if (!enabled) return new Response("Set BACKEND_URL to connect the API.", { status: 503 });

  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  return dispatch(routes, request, session);
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST };
