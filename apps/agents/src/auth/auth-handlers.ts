import type { AuthRateLimitBucket } from "@tuja/server-auth/make-auth";
import { makeRateLimiter } from "@tuja/server-clients/make-rate-limiter";
import { after } from "next/server";
import "server-only";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { getAgentsEmailSender } from "#src/email/get-agents-email-sender.ts";
import { hasRedis } from "#src/has-redis.ts";
import { clientIp } from "./client-ip.ts";
import { getAuthSecret } from "./get-auth-secret.ts";
import { isAllowedAgentsOrigin } from "./is-allowed-agents-origin.ts";
import { makeAgentsAuth } from "./make-agents-auth.ts";

/** The rate limits of the sign-in routes. Without Redis they are off, which only a local server permits. */
const limiter = makeRateLimiter<AuthRateLimitBucket>({
  prefix: "agents:rate:auth",
  limits: {
    auth: { tokens: 10, window: "60 s" },
    "recovery-email-ip": { tokens: 10, window: "1 h" },
    "recovery-email-address": { tokens: 3, window: "1 h" },
    "sign-up-ip": { tokens: 10, window: "1 h" },
    "sign-up-address": { tokens: 3, window: "1 h" },
  },
  isOn: hasRedis,
});

export const authHandlers = makeAgentsAuth({
  getDb: () => (process.env.AGENTS_DATABASE_URL ? getAgentsDb() : null),
  now: () => new Date(),
  authSecret: getAuthSecret,
  isAllowedOrigin: isAllowedAgentsOrigin,
  limitRequest: (bucket, identifier) => {
    if (process.env.VERCEL_URL && !hasRedis()) {
      throw new Error(
        "Agents needs Upstash Redis for its rate limits: set KV_REST_API_URL and KV_REST_API_TOKEN.",
      );
    }
    return limiter.limit(bucket, identifier);
  },
  refundRequest: limiter.refund,
  clientIp,
  emailSender: getAgentsEmailSender,
  afterResponse: after,
});
