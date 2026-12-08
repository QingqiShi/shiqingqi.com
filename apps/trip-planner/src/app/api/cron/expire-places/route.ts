import { isCronAuthorised } from "@tuja/server-auth/is-cron-authorised";
import { expireLocations } from "#src/places/expire-locations.ts";

/** Vercel Cron, once a day: clears the coordinates of places that Google does not let the app keep any longer. */
export async function GET(request: Request) {
  if (!isCronAuthorised(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const cleared = await expireLocations();
  return Response.json({ ok: true, cleared });
}
