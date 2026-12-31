import { desc, eq, sql } from "drizzle-orm";
import { tripMembers, tripRevisions, trips } from "#src/db/schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "./as-viewer.ts";
import { storedTripSchema } from "./trip-schema.ts";
import type { Trip } from "./types.ts";

export interface ViewedTrip {
  id: string;
  trip: Trip;
  role: "owner" | "editor";
}

/**
 * The trips that the user is a member of, soonest departure first. A visitor
 * who is not signed in has none.
 *
 * The query has no filter of its own: row-level security gives `trips_app`
 * only the revisions of the user's trips, and only the user's own member
 * rows.
 */
export async function readTrips(
  db: TripsDb,
  userId: string | null,
): Promise<ViewedTrip[]> {
  if (userId === null) return [];
  const rows = await asViewer(db, userId, (tx) =>
    tx
      .selectDistinctOn([tripRevisions.tripId], {
        id: tripRevisions.tripId,
        document: tripRevisions.document,
        role: tripMembers.role,
      })
      .from(tripRevisions)
      .innerJoin(tripMembers, eq(tripMembers.tripId, tripRevisions.tripId))
      .orderBy(tripRevisions.tripId, desc(tripRevisions.revision)),
  );
  return rows
    .map((row) => ({
      id: row.id,
      trip: storedTripSchema.parse(row.document),
      role: row.role,
    }))
    .sort((a, b) => a.trip.days[0].date.localeCompare(b.trip.days[0].date));
}

export interface DeletedTrip {
  id: string;
  title: string;
  deletedAt: Date;
}

/** The deleted trips that the user owns, newest deletion first. */
export async function readDeletedTrips(
  db: TripsDb,
  userId: string,
): Promise<DeletedTrip[]> {
  const rows = await asViewer(db, userId, (tx) =>
    tx
      .select({
        id: sql<string>`trip_id`,
        document: sql<unknown>`document`,
        deletedAt: sql`deleted_at`.mapWith(trips.deletedAt),
      })
      .from(sql`public.trips_viewer_deleted()`)
      .orderBy(sql`deleted_at desc, trip_id`),
  );
  return rows.map(({ id, document, deletedAt }) => ({
    id,
    title: storedTripSchema.parse(document).title,
    deletedAt,
  }));
}
