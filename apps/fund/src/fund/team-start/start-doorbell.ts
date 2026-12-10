import { getRedisClient } from "@tuja/server-clients/get-redis-client";
import "server-only";
import { hasRedis } from "#src/has-redis.ts";
import {
  START_REQUEST_LIFETIME_MS,
  type StartRequest,
} from "./request-start.ts";

/**
 * Tells the Mac's listener that a start request may wait, without a query
 * of the database. The listener asks every 30 seconds, and the database
 * would never get to scale to zero if each of those asks reached it.
 */
export interface StartDoorbell {
  ring: (request: StartRequest) => Promise<void>;
  /** What the doorbell rings for, or null when it is silent. */
  listen: () => Promise<string | null>;
  /** Silences the doorbell, unless it now rings for something other than `heard`. */
  silence: (heard: string) => Promise<void>;
}

/** On a local server, which has a free database, the doorbell always rings. */
const ALWAYS_RINGING: StartDoorbell = {
  ring: () => Promise.resolve(),
  listen: () => Promise.resolve("local"),
  silence: () => Promise.resolve(),
};

const SILENCE_IF_UNCHANGED = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

/** Production, preview and other apps share the Redis instance. */
function doorbellKey(): string {
  return `fund:start-doorbell:${process.env.VERCEL_ENV ?? "unknown"}`;
}

function redisDoorbell(): StartDoorbell {
  const redis = getRedisClient();
  const key = doorbellKey();
  return {
    ring: async ({ id, requestedAt }) => {
      await redis.set(key, id, {
        pxat: requestedAt.getTime() + START_REQUEST_LIFETIME_MS + 60_000,
      });
    },
    listen: () => redis.get<string>(key),
    silence: async (heard) => {
      await redis.eval(SILENCE_IF_UNCHANGED, [key], [heard]);
    },
  };
}

/** The doorbell of this server: Upstash Redis on Vercel, and one that always rings elsewhere. */
export function startDoorbell(): StartDoorbell {
  if (!process.env.VERCEL_URL) return ALWAYS_RINGING;
  if (!hasRedis()) {
    throw new Error(
      "Paper Fund needs Upstash Redis for the start doorbell: set KV_REST_API_URL and KV_REST_API_TOKEN.",
    );
  }
  return redisDoorbell();
}
