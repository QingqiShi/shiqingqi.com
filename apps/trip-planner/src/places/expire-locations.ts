import { sql } from "drizzle-orm";
import "server-only";
import { getTripsDb } from "#src/db/get-trips-db.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";

/** Clears the coordinates that are too old to keep, with no viewer (`trips_expire_place_locations`), and gives how many. */
export async function expireLocations(
  db: TripsDb = getTripsDb(),
): Promise<number> {
  const [{ cleared }] = await asViewer(db, null, (tx) =>
    tx
      .select({ cleared: sql<number>`cleared` })
      .from(sql`public.trips_expire_place_locations() as cleared`),
  );
  return cleared;
}
