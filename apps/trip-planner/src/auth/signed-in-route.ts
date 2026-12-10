import { isSameOrigin } from "@tuja/server-auth/is-same-origin";
import { readRequestCookie } from "@tuja/server-auth/read-request-cookie";
import "server-only";
import type { z } from "zod";
import { getTripsDb } from "#src/db/get-trips-db.ts";
import type { TripsDb } from "#src/db/types.ts";
import { resolveSession } from "./resolve-session.ts";
import { tripsSessionCookie } from "./trips-session-cookie.ts";

/** A JSON response that no cache stores (`Cache-Control: no-store`). */
export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** The user id of a signed-in request from a page of this app. Otherwise the error response: 403 for another origin, 401 when there is no live session. */
export async function requireUserId(
  request: Request,
  db: TripsDb = getTripsDb(),
): Promise<string | Response> {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);
  const token = readRequestCookie(request, tripsSessionCookie.name);
  const resolved = token
    ? await resolveSession(db, token, {
        now: new Date(),
        allowRefresh: false,
      })
    : null;
  return resolved?.session.userId ?? json({ error: "unauthorized" }, 401);
}

/** A route for a signed-in user. It calls `run` with the user id, the body that `schema` parsed, and the request. */
export function signedInRoute<T>(
  schema: z.ZodType<T>,
  run: (userId: string, body: T, request: Request) => Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    const userId = await requireUserId(request);
    if (typeof userId !== "string") return userId;
    const body = schema.safeParse(await request.json().catch(() => null));
    if (!body.success) return json({ error: "invalid_body" }, 400);
    return run(userId, body.data, request);
  };
}
