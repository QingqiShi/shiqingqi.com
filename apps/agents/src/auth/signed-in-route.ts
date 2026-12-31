import { isSameOrigin } from "@tuja/server-auth/is-same-origin";
import { readRequestCookie } from "@tuja/server-auth/read-request-cookie";
import "server-only";
import type { z } from "zod";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { agentsSessionCookie } from "./agents-session-cookie.ts";
import { resolveSession } from "./resolve-session.ts";
import type { AgentsSession } from "./types.ts";

/** A JSON response that no cache stores. */
export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** A route for a signed-in user, called by a page of this app. `run` receives the request body as `schema` parsed it. */
export function signedInRoute<T>(
  schema: z.ZodType<T>,
  run: (body: T, session: AgentsSession) => Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);
    const token = readRequestCookie(request, agentsSessionCookie.name);
    const session = token ? await resolveSession(getAgentsDb(), token) : null;
    if (!session) return json({ error: "unauthorized" }, 401);
    const body = schema.safeParse(await request.json().catch(() => null));
    if (!body.success) return json({ error: "invalid_body" }, 400);
    return run(body.data, session);
  };
}
