import { desc, eq, sql } from "drizzle-orm";
import { tripRevisions } from "#src/db/schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer, type Transaction } from "./as-viewer.ts";
import { applyOps, type ApplyResult } from "./ops/apply-ops.ts";
import { newTrip, type NewTrip } from "./ops/new-trip.ts";
import type { Op } from "./ops/op-schema.ts";
import { storedTripSchema, tripSchema } from "./trip-schema.ts";
import type { Trip } from "./types.ts";

export type ChangeResult =
  | { status: "applied"; revision: number; trip: Trip }
  | Exclude<ApplyResult, { status: "applied" }>
  /** No trip with this id that the user is a member of. */
  | { status: "not_found" };

const SAVE_ATTEMPTS = 5;

/** A change that `changeIn` saved, with the trip as it was before. */
export type SavedChange = Extract<ChangeResult, { status: "applied" }> & {
  before: Trip;
};

/**
 * One attempt of `change`, run in a transaction of `asViewer` so that a
 * caller can join it with other writes. When another save of the trip comes
 * between the read and the save, run the whole transaction again with
 * `retrySaves`.
 */
async function changeIn(
  tx: Transaction,
  tripId: string,
  ops: readonly Op[],
): Promise<SavedChange | Exclude<ChangeResult, { status: "applied" }>> {
  const rows = await tx
    .select({
      revision: tripRevisions.revision,
      document: tripRevisions.document,
      // As text, which keeps the microseconds that a `Date` drops.
      updatedAt: sql<string>`${tripRevisions.updatedAt}::text`,
    })
    .from(tripRevisions)
    .where(eq(tripRevisions.tripId, tripId))
    .orderBy(desc(tripRevisions.revision))
    .limit(1);
  const newest = rows.at(0);
  if (!newest) return { status: "not_found" };
  const before = storedTripSchema.parse(newest.document);
  const result = applyOps(before, ops);
  if (result.status !== "applied") return result;
  const [{ saved }] = await tx
    .select({ saved: sql<number | null>`saved` })
    .from(
      sql`public.trips_save(${tripId}, ${newest.revision}, ${newest.updatedAt}::timestamptz, ${JSON.stringify(result.trip)}::jsonb) as saved`,
    );
  if (saved === null) return { status: "not_found" };
  return { status: "applied", revision: saved, trip: result.trip, before };
}

/**
 * Runs `attempt` again when another save of the trip came between its read
 * and its save, so that neither save is lost.
 */
export async function retrySaves<T>(attempt: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (tries < SAVE_ATTEMPTS && isSerializationFailure(error)) continue;
      throw error;
    }
  }
}

/**
 * Applies a batch of ops to the newest revision of a trip and saves the
 * result, as the user. The database lets only an owner or an editor of the
 * trip save (`trips_save`). When another save of the trip comes between the
 * read and the save, it reads and applies again, so that neither save is
 * lost. The `expect` of each op then returns a conflict if the other save
 * changed the same thing.
 */
async function change(
  db: TripsDb,
  userId: string,
  tripId: string,
  ops: readonly Op[],
): Promise<ChangeResult> {
  const result = await retrySaves(() =>
    asViewer(db, userId, (tx) => changeIn(tx, tripId, ops)),
  );
  if (result.status !== "applied") return result;
  return { status: "applied", revision: result.revision, trip: result.trip };
}

/**
 * `create` for a given trip, run in a transaction of `asViewer` so that a
 * caller can join it with other writes. The trip must be valid.
 */
async function createIn(tx: Transaction, trip: Trip): Promise<string> {
  const [{ tripId }] = await tx
    .select({ tripId: sql<string | null>`trip_id` })
    .from(
      sql`public.trips_create(${JSON.stringify(tripSchema.parse(trip))}::jsonb) as trip_id`,
    );
  if (tripId === null) throw new Error("No user to own the trip.");
  return tripId;
}

/** Creates a trip with the user as its owner, and returns its id. */
function create(db: TripsDb, userId: string, input: NewTrip): Promise<string> {
  return asViewer(db, userId, (tx) => createIn(tx, newTrip(input)));
}

/** Closes a trip for all its members and ends its invites. `undelete` opens it again. Only an owner can; any other user gets false. */
async function remove(
  db: TripsDb,
  userId: string,
  tripId: string,
): Promise<boolean> {
  const [{ deleted }] = await asViewer(db, userId, (tx) =>
    tx
      .select({ deleted: sql<boolean>`deleted` })
      .from(sql`public.trips_delete(${tripId}) as deleted`),
  );
  return deleted;
}

/** Opens a deleted trip again, for all its members. Only an owner can; any other user gets false. */
async function undelete(
  db: TripsDb,
  userId: string,
  tripId: string,
): Promise<boolean> {
  const [{ restored }] = await asViewer(db, userId, (tx) =>
    tx
      .select({ restored: sql<boolean>`restored` })
      .from(sql`public.trips_undelete(${tripId}) as restored`),
  );
  return restored;
}

/** Whether a save failed because of another save of the trip (Postgres error 40001, a serialization failure). */
export function isSerializationFailure(error: unknown): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ("code" in cause && cause.code === "40001") return true;
  }
  return false;
}

/**
 * The one way to change the trip tables. Each function runs as the user,
 * and the database checks that the user may do it.
 */
export const writeTrips = {
  change,
  changeIn,
  create,
  createIn,
  remove,
  undelete,
};
