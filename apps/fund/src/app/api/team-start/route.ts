import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  cancelStartRequest,
  requestStart,
} from "#src/fund/team-start/request-start.ts";
import { startDoorbell } from "#src/fund/team-start/start-doorbell.ts";

/** The user asks the team to start work. The Mac's listener picks the request up. */
export async function POST(request: Request) {
  return signedInRoute(z.object({}), async () => {
    const doorbell = startDoorbell();
    const db = getFundDb();
    const pending = await requestStart(db);
    try {
      await doorbell.ring(pending);
    } catch (error) {
      // The Mac would never hear this request, so it must not wait on the Desk for 15 minutes.
      await cancelStartRequest(db);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
