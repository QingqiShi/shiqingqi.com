import { getRedisClient } from "@tuja/server-clients/get-redis-client";
import "server-only";
import { hasRedis } from "#src/has-redis.ts";
import {
  START_REQUEST_LIFETIME_MS,
  type StartRequest,
} from "./request-start.ts";

/**
 * A copy in Redis of the id of the start request that waits for the Mac.
 * The listener asks every 30 seconds whether a request waits. The poll reads
 * this copy instead of the database, so that the database can scale to zero.
 */
export interface WaitingRequestId {
  save: (request: StartRequest) => Promise<void>;
  /** The id of the waiting request, or null when none waits. */
  read: () => Promise<string | null>;
  /** Deletes the copy while it still holds `id`, so that the id of a newer request stays. */
  clear: (id: string) => Promise<void>;
}

const DELETE_IF_UNCHANGED = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

/** Production, preview and other apps share the Redis instance. */
function redisKey(): string {
  return `fund:waiting-start-request:${process.env.VERCEL_ENV ?? "unknown"}`;
}

/**
 * The copy on Vercel, in Upstash Redis. A local server keeps no copy, so its
 * poll reads the local database every time.
 */
export function waitingRequestId(): WaitingRequestId | null {
  if (!process.env.VERCEL_URL) return null;
  if (!hasRedis()) {
    throw new Error(
      "Paper Fund needs Upstash Redis for the id of a waiting start request: set KV_REST_API_URL and KV_REST_API_TOKEN.",
    );
  }
  const redis = getRedisClient();
  const key = redisKey();
  return {
    save: async ({ id, requestedAt }) => {
      await redis.set(key, id, {
        pxat: requestedAt.getTime() + START_REQUEST_LIFETIME_MS + 60_000,
      });
    },
    read: () => redis.get<string>(key),
    clear: async (id) => {
      await redis.eval(DELETE_IF_UNCHANGED, [key], [id]);
    },
  };
}
