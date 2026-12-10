import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { cancelStartRequest } from "#src/fund/team-start/request-start.ts";
import { startDoorbell } from "#src/fund/team-start/start-doorbell.ts";

/** The user withdraws the start request that waits for the Mac. */
export async function POST(request: Request) {
  return signedInRoute(z.object({}), async () => {
    const doorbell = startDoorbell();
    const cancelled = await cancelStartRequest(getFundDb());
    if (cancelled !== null) await doorbell.silence(cancelled);
    return json({ ok: true });
  })(request);
}
