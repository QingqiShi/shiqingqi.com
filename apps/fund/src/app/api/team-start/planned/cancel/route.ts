import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { cancelPlannedStart } from "#src/fund/team-start/plan-start.ts";

/** The user cancels a session that the portfolio manager planned. When it no longer waits, nothing changes. */
export async function POST(request: Request) {
  return signedInRoute(z.object({ id: z.uuid() }), async ({ id }) => {
    await cancelPlannedStart(getFundDb(), { id, by: "investor" });
    return json({ ok: true });
  })(request);
}
