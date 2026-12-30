import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { lastSessionStart } from "../team-sessions/last-session-start.ts";
import { startRequests } from "./start-requests-schema.ts";

/** How long a start request waits for the Mac to claim it. */
export const START_REQUEST_LIFETIME_MS = 15 * 60 * 1000;

/** How long after the Mac claimed a request or a planned start the page still expects the team to start. A start that fails before the runner reports anything, such as a failed `git fetch`, never ends the wait otherwise. */
export const STARTING_MS = 15 * 60 * 1000;

export type StartRequestRow = typeof startRequests.$inferSelect;

export type StartRequest = Pick<StartRequestRow, "id" | "requestedAt">;

/**
 * Where a start request stands at `now`. A team session that began or
 * resumed at or after the request was made, or claimed, has answered it;
 * `lastStart` is when one last did. An unanswered request that no one
 * claimed is pending while `now - requestedAt < START_REQUEST_LIFETIME_MS`,
 * and expired after that.
 */
export function startRequestPhase(
  request: StartRequestRow,
  now: Date,
  lastStart: Date | null,
): "pending" | "expired" | "claimed" | "stalled" | "answered" | "cancelled" {
  if (request.cancelledAt !== null) return "cancelled";
  const since = request.claimedAt ?? request.requestedAt;
  if (lastStart !== null && lastStart >= since) return "answered";
  const age = now.getTime() - since.getTime();
  if (request.claimedAt !== null) {
    return age < STARTING_MS ? "claimed" : "stalled";
  }
  return age < START_REQUEST_LIFETIME_MS ? "pending" : "expired";
}

/** The user's latest start request, or null when there is none. */
export async function latestStartRequest(
  db: FundDb,
): Promise<StartRequestRow | null> {
  return (
    (
      await db
        .select()
        .from(startRequests)
        .orderBy(desc(startRequests.requestedAt))
        .limit(1)
    ).at(0) ?? null
  );
}

/** Keeps a request, a cancel and a claim from acting on the pending request at once. */
async function lockStartRequests(tx: FundDb): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(7366, 4)`);
}

/**
 * The request that waits for the Mac. Only the latest request can wait: a
 * request is made only when none waits, and a request that stopped waiting
 * never waits again.
 */
async function pendingRequest(
  tx: FundDb,
  now: Date,
): Promise<StartRequest | null> {
  const request = await latestStartRequest(tx);
  if (request === null) return null;
  return startRequestPhase(request, now, await lastSessionStart(tx)) ===
    "pending"
    ? { id: request.id, requestedAt: request.requestedAt }
    : null;
}

/** The pending request `id`, unless a claim or a cancel took it since it was read. */
function stillWaits(id: string) {
  return and(
    eq(startRequests.id, id),
    isNull(startRequests.claimedAt),
    isNull(startRequests.cancelledAt),
  );
}

/** The user asks the team to start. When a request already waits for the Mac, this returns it instead of making a second one. */
export async function requestStart(
  db: FundDb,
  { now = new Date() }: { now?: Date } = {},
): Promise<StartRequest> {
  return runTransaction(db, async (tx) => {
    await lockStartRequests(tx);
    const pending = await pendingRequest(tx, now);
    if (pending !== null) return pending;
    const [created] = await tx
      .insert(startRequests)
      .values({ requestedAt: now })
      .returning({
        id: startRequests.id,
        requestedAt: startRequests.requestedAt,
      });
    return created;
  });
}

/** The user withdraws the request that waits for the Mac. Returns the id of the cancelled request, or null when none waited. */
export async function cancelStartRequest(
  db: FundDb,
  { now = new Date() }: { now?: Date } = {},
): Promise<string | null> {
  return runTransaction(db, async (tx) => {
    await lockStartRequests(tx);
    const pending = await pendingRequest(tx, now);
    if (pending === null) return null;
    const cancelled = await tx
      .update(startRequests)
      .set({ cancelledAt: now })
      .where(stillWaits(pending.id))
      .returning({ id: startRequests.id });
    return cancelled.at(0)?.id ?? null;
  });
}

/** The Mac takes the request that waits for it. Only one claim of a request succeeds. Returns null when no request waits. */
export async function claimStartRequest(
  db: FundDb,
  { now = new Date() }: { now?: Date } = {},
): Promise<StartRequest | null> {
  return runTransaction(db, async (tx) => {
    await lockStartRequests(tx);
    const pending = await pendingRequest(tx, now);
    if (pending === null) return null;
    const claimed = await tx
      .update(startRequests)
      .set({ claimedAt: now })
      .where(stillWaits(pending.id))
      .returning({ id: startRequests.id });
    return claimed.length === 0 ? null : pending;
  });
}
