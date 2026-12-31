import { makeRateLimiter } from "@tuja/server-clients/make-rate-limiter";
import "server-only";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { json } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { hasRedis } from "#src/has-redis.ts";

const limiter = makeRateLimiter<"project">({
  prefix: "agents:rate:api",
  limits: { project: { tokens: 300, window: "60 s" } },
  isOn: hasRedis,
});

/** Null while the project may send requests, or the seconds to wait. A failure of Redis must not stop the agents of our users. */
async function secondsToWait(projectId: string): Promise<number | null> {
  try {
    const { success, reset } = await limiter.limit("project", projectId);
    if (success) return null;
    return Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  } catch (error) {
    console.error("The rate limit of the API could not be checked.", error);
    return null;
  }
}

/** A route of the public API, for an app's server that sends an API key. `run` gets the project of the key. */
export function apiRoute<Params>(
  run: (
    request: Request,
    params: Params,
    projectId: string,
  ) => Promise<Response>,
) {
  return async (
    request: Request,
    context: { params: Promise<Params> },
  ): Promise<Response> => {
    const key = /^Bearer (\S+)$/.exec(
      request.headers.get("Authorization") ?? "",
    )?.[1];
    const db = getAgentsDb();
    const projectId = key
      ? await apiKeyStore.projectOf(db, key, new Date())
      : null;
    if (projectId === null) {
      return json(
        { error: "Send a valid API key as `Authorization: Bearer <key>`." },
        401,
      );
    }
    const wait = await secondsToWait(projectId);
    if (wait !== null) {
      const response = json({ error: "Too many requests." }, 429);
      response.headers.set("Retry-After", String(wait));
      return response;
    }
    return run(request, await context.params, projectId);
  };
}
