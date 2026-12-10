import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import type { FundDb } from "#src/db/types.ts";
import { claimStartRequest } from "./request-start.ts";
import type { WaitingRequestId } from "./waiting-request-id.ts";

export interface StartPollDeps {
  /** `FUND_RUNNER_SECRET`; without it the poll answers 503. */
  secret: string | undefined;
  waitingRequestId: () => WaitingRequestId | null;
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

/**
 * The poll of the Mac's listener: `POST /api/runner/start` with the runner
 * secret as a bearer token. It answers `start` when the listener has claimed
 * the user's start request and must start a runner process, and `wait`
 * otherwise. While Redis holds no waiting request, it answers without a
 * query of the database.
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
  const claim = () => claimStartRequest(deps.db(), { now: deps.now?.() });
  const copy = deps.waitingRequestId();
  if (copy === null) return plain((await claim()) === null ? "wait" : "start");
  const waiting = await copy.read();
  if (waiting === null) return plain("wait");
  const claimed = await claim();
  try {
    await copy.clear(waiting);
  } catch (error) {
    // The claim is already stored, so the Mac must still start. A copy left in Redis only costs one query of the database on the next poll.
    console.error(
      "Could not delete the waiting request's id from Redis:",
      error,
    );
  }
  return plain(claimed === null ? "wait" : "start");
}
