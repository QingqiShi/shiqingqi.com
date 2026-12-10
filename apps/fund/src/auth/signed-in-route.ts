import { isSameOrigin } from "@tuja/server-auth/is-same-origin";
import { readRequestCookie } from "@tuja/server-auth/read-request-cookie";
import "server-only";
import type { z } from "zod";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundSessionCookie } from "./fund-session-cookie.ts";
import { resolveSession } from "./resolve-session.ts";

/** A JSON response that no cache stores. */
export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** The user id of the request's session cookie, or null. It does not check the origin. */
export async function sessionUserId(request: Request): Promise<string | null> {
  const token = readRequestCookie(request, fundSessionCookie.name);
  const resolved = token
    ? await resolveSession(getFundDb(), token, {
        now: new Date(),
        allowRefresh: false,
      })
    : null;
  return resolved?.session.userId ?? null;
}

/** The user id of a signed-in request that a page of this app sent, or the denial. */
export async function requireUserId(
  request: Request,
): Promise<string | Response> {
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);
  return (await sessionUserId(request)) ?? json({ error: "unauthorized" }, 401);
}

/**
 * The user id of a signed-in read that a page of this app sent, or the
 * denial. A browser sends no `Origin` header on a same-origin GET, so this
 * checks `Sec-Fetch-Site`, which every browser of the user sends.
 */
export async function requireReader(
  request: Request,
): Promise<string | Response> {
  if (request.headers.get("Sec-Fetch-Site") !== "same-origin") {
    return json({ error: "forbidden" }, 403);
  }
  return (await sessionUserId(request)) ?? json({ error: "unauthorized" }, 401);
}

/** A route for a signed-in user. `run` receives the request body as `schema` parsed it, and the request. */
export function signedInRoute<T>(
  schema: z.ZodType<T>,
  run: (body: T, request: Request) => Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    const userId = await requireUserId(request);
    if (typeof userId !== "string") return userId;
    const body = schema.safeParse(await request.json().catch(() => null));
    if (!body.success) return json({ error: "invalid_body" }, 400);
    return run(body.data, request);
  };
}
