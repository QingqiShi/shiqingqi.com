import { after } from "next/server";
import "server-only";
import type { TripsDb } from "#src/db/types.ts";
import type { Trip } from "#src/trips/types.ts";
import { ensureTripPlaces } from "./ensure-trip-places.ts";
import { getGooglePlaces } from "./google-places.ts";
import type { TripLocations } from "./types.ts";

const WAIT_MS = 4_000;

/**
 * Finds where the trip's places are, for a response to the user, who must be
 * a member of the trip. It waits at most 4 seconds for Google. Lookups that
 * are not done by then finish after the response, and the next read has
 * their results.
 */
export async function locateTrip(
  db: TripsDb,
  userId: string,
  tripId: string,
  trip: Trip,
): Promise<TripLocations> {
  const placed = await ensureTripPlaces(db, userId, tripId, trip, {
    waitMs: WAIT_MS,
  });
  if (placed.rest) after(placed.rest);
  return placed.locations;
}

/**
 * Looks up the trip's places for a response that does not include them. The
 * lookups start now, and the response does not wait for them.
 */
export function locateAfterResponse(
  db: TripsDb,
  userId: string,
  tripId: string,
  trip: Trip,
): void {
  const google = getGooglePlaces();
  if (!google) return;
  after(
    ensureTripPlaces(db, userId, tripId, trip, { google }).then(
      ({ rest }) => rest,
    ),
  );
}
