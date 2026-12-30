import { getRedisClient } from "@tuja/server-clients/get-redis-client";
import "server-only";
import { hasRedis } from "#src/has-redis.ts";
import {
  START_REQUEST_LIFETIME_MS,
  type StartRequest,
} from "./request-start.ts";

/** The time of the earliest planned start that waits: `none` when none waits, and `unknown` when Redis does not say. */
export type NextPlannedStart = Date | "none" | "unknown";

/**
 * A copy in Redis of what can start the team: the id of the start request
 * that waits for the Mac, and the time of the earliest planned start that
 * waits. The listener polls every 30 seconds. The poll reads this copy
 * instead of the database, so that the database can scale to zero.
 */
export interface WaitingStarts {
  read: () => Promise<{
    /** The id of the waiting request, or null when none waits. */
    requestId: string | null;
    nextPlanned: NextPlannedStart;
  }>;
  saveRequest: (request: StartRequest) => Promise<void>;
  /** Deletes the request's copy while it still holds `id`, so that the id of a newer request stays. */
  clearRequest: (id: string) => Promise<void>;
  /** Only `saveNextPlannedStart` calls this, because it holds the lock that keeps the copy in step with the database. */
  saveNextPlanned: (at: Date | null) => Promise<void>;
}

const DELETE_IF_UNCHANGED = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

const NONE_PLANNED = "none";

/** Production, preview and other apps share the Redis instance. */
function redisKey(name: string): string {
  return `fund:${name}:${process.env.VERCEL_ENV ?? "unknown"}`;
}

export function readNextPlanned(value: string | null): NextPlannedStart {
  if (value === NONE_PLANNED) return "none";
  const at = new Date(value ?? "");
  return Number.isNaN(at.getTime()) ? "unknown" : at;
}

/**
 * The copy on Vercel, in Upstash Redis. A local server keeps no copy, so its
 * poll reads the local database every time.
 */
export function waitingStarts(): WaitingStarts | null {
  if (!process.env.VERCEL_URL) return null;
  if (!hasRedis()) {
    throw new Error(
      "Paper Fund needs Upstash Redis for the starts that wait for the Mac: set KV_REST_API_URL and KV_REST_API_TOKEN.",
    );
  }
  const redis = getRedisClient();
  const requestKey = redisKey("waiting-start-request");
  const plannedKey = redisKey("next-planned-start");
  return {
    read: async () => {
      const [requestId, planned] = await redis.mget<
        [string | null, string | null]
      >(requestKey, plannedKey);
      return { requestId, nextPlanned: readNextPlanned(planned) };
    },
    saveRequest: async ({ id, requestedAt }) => {
      await redis.set(requestKey, id, {
        pxat: requestedAt.getTime() + START_REQUEST_LIFETIME_MS + 60_000,
      });
    },
    clearRequest: async (id) => {
      await redis.eval(DELETE_IF_UNCHANGED, [requestKey], [id]);
    },
    // The key never expires: a missing key means that Redis lost it, and the poll then reads the database.
    saveNextPlanned: async (at) => {
      await redis.set(plannedKey, at?.toISOString() ?? NONE_PLANNED);
    },
  };
}
