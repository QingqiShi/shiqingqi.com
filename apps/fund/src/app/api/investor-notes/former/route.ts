import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { loadFormerTeamNotes } from "#src/fund/views/load-investor-notes.ts";

/** Every note the user wrote to the former team, for the sheet that the Desk opens on request. */
export async function GET(request: Request) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  return json({ notes: await loadFormerTeamNotes(getFundDb()) });
}
