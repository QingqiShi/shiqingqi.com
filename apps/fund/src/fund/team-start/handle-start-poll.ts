import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import { runTransaction } from "@tuja/server-db/run-transaction";
import type { FundDb } from "#src/db/types.ts";
import { claimPlannedStarts, saveNextPlannedStart } from "./plan-start.ts";
import { claimStartRequest } from "./request-start.ts";
import type { WaitingStarts } from "./waiting-starts.ts";

export interface StartPollDeps {
  /** `FUND_RUNNER_SECRET`; without it the poll answers 503. */
  secret: string | undefined;
  waitingStarts: () => WaitingStarts | null;
  db: () => FundDb;
  now?: () => Date;
}

function plain(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

/** Claims the user's start request and every planned start that is due. One runner process answers them all. */
async function claimStarts(db: FundDb, now: Date): Promise<boolean> {
  return runTransaction(db, async (tx) => {
    const request = await claimStartRequest(tx, { now });
    const planned = await claimPlannedStarts(tx, { now });
    return request !== null || planned.length > 0;
  });
}

/**
 * The poll of the Mac's listener: `POST /api/runner/start` with the runner
 * secret as a bearer token. It answers `start` when the listener has claimed
 * the user's start request or a planned start and must start a runner
 * process, and `wait` otherwise. While Redis holds no waiting request and no
 * planned start that is due, it answers without a query of the database.
 */
export async function handleStartPoll(
  request: Request,
  deps: StartPollDeps,
): Promise<Response> {
  if (!deps.secret) return plain("not configured", 503);
  const authorization = request.headers.get("Authorization") ?? "";
  if (!constantTimeEqual(authorization, `Bearer ${deps.secret}`)) {
    return plain("unauthorized", 401);
  }
  const now = deps.now?.() ?? new Date();
  const copy = deps.waitingStarts();
  if (copy === null) {
    return plain((await claimStarts(deps.db(), now)) ? "start" : "wait");
  }
  const { requestId, nextPlanned } = await copy.read();
  const nonePlannedIsDue =
    nextPlanned === "none" || (nextPlanned !== "unknown" && nextPlanned > now);
  if (requestId === null && nonePlannedIsDue) return plain("wait");
  const db = deps.db();
  const claimed = await claimStarts(db, now);
  try {
    if (requestId !== null) await copy.clearRequest(requestId);
    await saveNextPlannedStart(db, copy, now);
  } catch (error) {
    // The claim is already stored, so the Mac must still start. A copy left in Redis only costs one query of the database on the next poll.
    console.error("Could not update the waiting starts in Redis:", error);
  }
  return plain(claimed ? "start" : "wait");
}
