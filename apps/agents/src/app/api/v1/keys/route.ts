import { makeRateLimiter } from "@tuja/server-clients/make-rate-limiter";
import { z } from "zod";
import { appName } from "#src/api-keys/app-name.ts";
import { keyRequestStore } from "#src/api-keys/key-request-store.ts";
import { clientIp } from "#src/auth/client-ip.ts";
import { json } from "#src/auth/signed-in-route.ts";
import { approvalUrl } from "#src/connect/approval-url.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { hasRedis } from "#src/has-redis.ts";

const limiter = makeRateLimiter<"ip">({
  prefix: "agents:rate:new-key",
  limits: { ip: { tokens: 20, window: "1 h" } },
  isOn: hasRedis,
});

const bodySchema = z.object({ app: appName });

/** Gives a coding agent an API key that opens nothing until a person approves it on `approveUrl`. */
export async function POST(request: Request): Promise<Response> {
  const { success, reset } = await limiter.limit("ip", clientIp(request));
  if (!success) {
    const response = json({ error: "Too many requests." }, 429);
    const seconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
    response.headers.set("Retry-After", String(seconds));
    return response;
  }
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return json(
      {
        error:
          'Send { "app": "<the name of your app>" }, in one line of at most 60 characters.',
      },
      400,
    );
  }
  const { id, key, ending, expiresAt } = await keyRequestStore.create(
    getAgentsDb(),
    body.data.app,
    new Date(),
  );
  return json({ key, ending, approveUrl: approvalUrl(id), expiresAt }, 201);
}
