import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";

/** The Desk's stamp, for a Desk that is open to notice when the team gives it something new to show. */
export async function GET(request: Request) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  return json({ stamp: await loadDeskStamp(getFundDb()) });
}
