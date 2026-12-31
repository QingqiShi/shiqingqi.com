import { and, desc, eq, sql } from "drizzle-orm";
import { tripMembers, tripRevisions } from "#src/db/schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import { canEditTrip } from "#src/trips/can-edit-trip.ts";
import { storedTripSchema } from "#src/trips/trip-schema.ts";
import type { Trip } from "#src/trips/types.ts";
import { isSerializationFailure } from "#src/trips/write-trips.ts";

/** A saved revision of a trip, as a member who can change the trip sees it. */
export interface TripRevision {
  number: number;
  /** When the revision was last saved. */
  savedAt: Date;
  /** `savedAt` as Postgres text. It keeps the microseconds that a `Date` drops, and `restore` uses it to detect that the trip changed. */
  stamp: string;
  /** Who saved it: the viewer, another member, or nobody known (an imported trip, or a user who left). */
  author: "you" | "member" | "unknown";
  /** Null when this build cannot read the stored document. */
  trip: Trip | null;
}

/** Each revision is a whole document, so a list of all of them could grow without end. */
const MAX_LISTED = 100;

export type RestoreResult =
  | { status: "restored"; revision: number }
  /** The trip changed after the user read it, or the revision is gone. */
  | { status: "conflict" }
  /** No trip with this id that the user can change. */
  | { status: "not_found" };

type Transaction = Parameters<Parameters<typeof asViewer>[2]>[0];

/** Whether the viewer is an owner or an editor of the trip. Row-level security shows only the viewer's own member row. */
async function canEdit(tx: Transaction, tripId: string) {
  const members = await tx
    .select({ role: tripMembers.role })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));
  return members.some((member) => canEditTrip(member.role));
}

function revisionOf(
  userId: string,
  row: {
    revision: number;
    savedAt: Date;
    stamp: string;
    authorId: string | null;
    document: unknown;
  },
): TripRevision {
  const parsed = storedTripSchema.safeParse(row.document);
  return {
    number: row.revision,
    savedAt: row.savedAt,
    stamp: row.stamp,
    author:
      row.authorId === null
        ? "unknown"
        : row.authorId === userId
          ? "you"
          : "member",
    trip: parsed.success ? parsed.data : null,
  };
}

const columns = {
  revision: tripRevisions.revision,
  savedAt: tripRevisions.updatedAt,
  stamp: sql<string>`${tripRevisions.updatedAt}::text`,
  authorId: tripRevisions.authorId,
  document: tripRevisions.document,
};

/** The newest 100 revisions of a trip, newest first, or null when the user cannot change the trip. */
async function list(
  db: TripsDb,
  userId: string,
  tripId: string,
): Promise<TripRevision[] | null> {
  return asViewer(db, userId, async (tx) => {
    if (!(await canEdit(tx, tripId))) return null;
    const rows = await tx
      .select(columns)
      .from(tripRevisions)
      .where(eq(tripRevisions.tripId, tripId))
      .orderBy(desc(tripRevisions.revision))
      .limit(MAX_LISTED);
    return rows.map((row) => revisionOf(userId, row));
  });
}

/**
 * One revision of a trip, together with the newest revision. A restore must
 * name the newest revision as the one the user saw. Null when the user cannot
 * change the trip or the revision does not exist.
 */
async function read(
  db: TripsDb,
  userId: string,
  tripId: string,
  revision: number,
): Promise<{ revision: TripRevision; newest: TripRevision } | null> {
  return asViewer(db, userId, async (tx) => {
    if (!(await canEdit(tx, tripId))) return null;
    const newestRows = await tx
      .select(columns)
      .from(tripRevisions)
      .where(eq(tripRevisions.tripId, tripId))
      .orderBy(desc(tripRevisions.revision))
      .limit(1);
    const rows = await tx
      .select(columns)
      .from(tripRevisions)
      .where(
        and(
          eq(tripRevisions.tripId, tripId),
          eq(tripRevisions.revision, revision),
        ),
      );
    const newest = newestRows.at(0);
    const row = rows.at(0);
    if (!newest || !row) return null;
    return {
      revision: revisionOf(userId, row),
      newest: revisionOf(userId, newest),
    };
  });
}

/**
 * Saves an older revision of a trip as its new newest revision, as the user,
 * by calling `trips_restore`. `seen` is the newest revision the user saw. If
 * the trip changed since, nothing changes and the result is a conflict.
 */
async function restore(
  db: TripsDb,
  userId: string,
  tripId: string,
  seen: { revision: number; stamp: string },
  revision: number,
): Promise<RestoreResult> {
  try {
    const [{ restored }] = await asViewer(db, userId, (tx) =>
      tx
        .select({ restored: sql<number | null>`restored` })
        .from(
          sql`public.trips_restore(${tripId}, ${seen.revision}, ${seen.stamp}::timestamptz, ${revision}) as restored`,
        ),
    );
    return restored === null
      ? { status: "not_found" }
      : { status: "restored", revision: restored };
  } catch (error) {
    if (isSerializationFailure(error)) return { status: "conflict" };
    throw error;
  }
}

/** The revisions of a trip, for members who can change it. Each function runs as the user, and the database checks the user's permission. */
export const tripHistory = { list, read, restore };
