import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import type { FundDb } from "#src/db/types.ts";
import { claimStartRequest } from "./request-start.ts";
import type { StartDoorbell } from "./start-doorbell.ts";

export interface StartPollDeps {
  /** `FUND_RUNNER_SECRET`; without it the poll answers 503. */
  secret: string | undefined;
  doorbell: () => StartDoorbell;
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
 * otherwise. While the doorbell is silent, it answers without a query of the
 * database.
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
  const doorbell = deps.doorbell();
  const heard = await doorbell.listen();
  if (heard === null) return plain("wait");
  const claimed = await claimStartRequest(deps.db(), { now: deps.now?.() });
  try {
    await doorbell.silence(heard);
  } catch (error) {
    // The claim stands, so the Mac must still start; a ringing doorbell only costs a query on the next poll.
    console.error("The start doorbell could not be silenced:", error);
  }
  return plain(claimed === null ? "wait" : "start");
}
