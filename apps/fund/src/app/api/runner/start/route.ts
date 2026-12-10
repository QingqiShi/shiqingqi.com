import { getFundDb } from "#src/db/get-fund-db.ts";
import { handleStartPoll } from "#src/fund/team-start/handle-start-poll.ts";
import { waitingRequestId } from "#src/fund/team-start/waiting-request-id.ts";

/** The poll of the Mac's listener. `handleStartPoll` checks the bearer secret. */
export async function POST(request: Request) {
  return handleStartPoll(request, {
    secret: process.env.FUND_RUNNER_SECRET || undefined,
    waitingRequestId,
    db: getFundDb,
  });
}
