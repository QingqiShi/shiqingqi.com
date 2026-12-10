import { isDeepStrictEqual } from "node:util";
import { eq, max } from "drizzle-orm";
import { tripRevisions, trips } from "#src/db/schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { storedTripSchema } from "./trip-schema.ts";

/**
 * Saves a trip document as the newest revision of the trip with this id,
 * and creates the trip when it does not exist. It throws when the document
 * fails the schema. When any revision of the trip already holds the
 * document, it saves nothing, so that seeding from an older commit does not
 * put an older document over a newer one.
 */
export async function importTrip(
  db: TripsDb,
  tripId: string,
  document: unknown,
): Promise<"created" | "revised" | "known"> {
  const trip = storedTripSchema.parse(document);
  return db.transaction(async (tx) => {
    await tx.insert(trips).values({ id: tripId }).onConflictDoNothing();
    await tx
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.id, tripId))
      .for("update");
    const revisions = await tx
      .select({ document: tripRevisions.document })
      .from(tripRevisions)
      .where(eq(tripRevisions.tripId, tripId));
    // A revision that a build with another schema saved can fail this
    // schema. It then counts as a different document.
    const isKnown = revisions.some((revision) => {
      const stored = storedTripSchema.safeParse(revision.document);
      return stored.success && isDeepStrictEqual(stored.data, trip);
    });
    if (isKnown) return "known";
    const [{ newest }] = await tx
      .select({ newest: max(tripRevisions.revision) })
      .from(tripRevisions)
      .where(eq(tripRevisions.tripId, tripId));
    await tx
      .insert(tripRevisions)
      .values({ tripId, revision: (newest ?? 0) + 1, document: trip });
    return newest === null ? "created" : "revised";
  });
}
