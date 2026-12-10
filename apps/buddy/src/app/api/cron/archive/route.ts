import { isCronAuthorised } from "@tuja/server-auth/is-cron-authorised";
import { archiveCareCounts } from "#src/server/archive/archive-care-counts.ts";
import { archiveUsageDays } from "#src/server/archive/archive-usage-days.ts";
import { getBuddyDb } from "#src/server/db/get-buddy-db.ts";
import { getMacRegistry } from "#src/server/macs/get-mac-registry.ts";
import { getBuddyBackend } from "#src/server/store/get-buddy-backend.ts";

export const maxDuration = 300;

/**
 * Vercel Cron, once a day: copies every Mac's days, with their models, and every page's care
 * counts from Redis into Postgres, then writes the accounts and Mac keys of
 * Postgres into Redis again, and restores a lost page care count.
 */
export async function GET(request: Request) {
  if (!isCronAuthorised(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = getBuddyDb();
  if (!db) {
    return Response.json({ error: "database not configured" }, { status: 503 });
  }
  const { kv } = getBuddyBackend();
  const written = await archiveUsageDays(kv, db);
  await archiveCareCounts(kv, db);
  await getMacRegistry().syncFrom(db);
  return Response.json({ ok: true, ...written });
}
