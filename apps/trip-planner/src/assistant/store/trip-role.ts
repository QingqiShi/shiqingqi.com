import { and, eq, sql } from "drizzle-orm";
import "server-only";
import { tripMembers } from "#src/db/schema.ts";
import type { Transaction } from "#src/trips/as-viewer.ts";
import { canEditTrip } from "#src/trips/can-edit-trip.ts";

/** The viewer's role in the trip, or null when the viewer cannot open it. */
async function read(tx: Transaction, tripId: string) {
  const rows = await tx
    .select({ role: tripMembers.role })
    .from(tripMembers)
    .where(
      and(
        eq(tripMembers.tripId, tripId),
        eq(tripMembers.userId, sql`public.trips_viewer_id()`),
      ),
    );
  return rows.at(0)?.role ?? null;
}

async function canEdit(tx: Transaction, tripId: string) {
  const role = await read(tx, tripId);
  return role !== null && canEditTrip(role);
}

export const tripRole = { read, canEdit };
