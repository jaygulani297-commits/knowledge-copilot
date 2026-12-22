import { NextResponse } from "next/server";
import { HttpError, SESSION_COOKIE, type Route } from "../router";

export const sessionRoutes: Route[] = [
  {
    method: "GET",
    path: "/demo-users",
    isPublic: true,
    handler: ({ store }) => store.users,
  },
  {
    method: "POST",
    path: "/session",
    isPublic: true,
    handler: async ({ request, store }) => {
      const { user_id } = (await request.json()) as { user_id: string };
      const user = store.users.find((item) => item.id === user_id);
      if (!user) throw new HttpError(401, "unknown_user", "Choose one of the demo accounts.");
      const response = NextResponse.json(user);
      response.cookies.set(SESSION_COOKIE, user.id, { httpOnly: true, sameSite: "lax", path: "/" });
      return response;
    },
  },
  {
    method: "DELETE",
    path: "/session",
    isPublic: true,
    handler: () => {
      const response = new NextResponse(null, { status: 204 });
      response.cookies.delete(SESSION_COOKIE);
      return response;
    },
  },
  { method: "GET", path: "/me", handler: ({ user }) => user },
];
