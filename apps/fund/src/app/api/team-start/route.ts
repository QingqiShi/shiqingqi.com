import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  cancelStartRequest,
  requestStart,
} from "#src/fund/team-start/request-start.ts";
import { waitingRequestId } from "#src/fund/team-start/waiting-request-id.ts";

/** The user asks the team to start work. The Mac's listener picks the request up. */
export async function POST(request: Request) {
  return signedInRoute(z.object({}), async () => {
    const copy = waitingRequestId();
    const db = getFundDb();
    const pending = await requestStart(db);
    try {
      await copy?.save(pending);
    } catch (error) {
      // The listener would never claim this request, so the home page must not show it as waiting for 15 minutes.
      await cancelStartRequest(db);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
