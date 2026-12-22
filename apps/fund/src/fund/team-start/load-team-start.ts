import { max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { lastSessionStart } from "../team-sessions/last-session-start.ts";
import { startRequestPhase, type StartRequestRow } from "./request-start.ts";
import { startReports } from "./start-reports-schema.ts";
import type { TeamStart } from "./types.ts";

/**
 * The user's latest start request, as the home page shows it. A claimed request
 * is also answered by a runner's report that it did not start, which the
 * home page shows on its own.
 */
export async function loadTeamStart(
  db: FundDb,
  request: StartRequestRow | null,
  now = new Date(),
): Promise<TeamStart> {
  if (request === null || request.cancelledAt !== null) {
    return { state: "none" };
  }
  const { requestedAt, claimedAt } = request;
  const [lastStart, reported] = await Promise.all([
    lastSessionStart(db),
    claimedAt === null
      ? null
      : db
          .select({ at: max(startReports.reportedAt) })
          .from(startReports)
          .then(([row]) => row.at),
  ]);
  const state = startRequestPhase(request, now, lastStart);
  if (claimedAt === null) {
    return state === "pending" || state === "expired"
      ? { state, at: requestedAt }
      : { state: "none" };
  }
  return (state === "claimed" || state === "stalled") &&
    (reported === null || reported < claimedAt)
    ? { state, at: claimedAt }
    : { state: "none" };
}
