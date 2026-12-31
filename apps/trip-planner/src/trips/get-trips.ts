import { cache } from "react";
import "server-only";
import { getPageSession } from "#src/auth/get-page-session.ts";
import { getTripsDb } from "#src/db/get-trips-db.ts";
import { locateTrip } from "#src/places/locate-trip.ts";
import type { TripLocations } from "#src/places/types.ts";
import {
  readDeletedTrips,
  readTrips,
  type DeletedTrip,
  type ViewedTrip,
} from "./read-trips.ts";
import type { Trip } from "./types.ts";

/** The signed-in user of this request, or null. Read once per request. */
export const getViewerId = cache(
  async (): Promise<string | null> => (await getPageSession())?.userId ?? null,
);

/** The trips that the signed-in user is a member of, read once per request. */
export const getTrips = cache(async (): Promise<ViewedTrip[]> =>
  readTrips(getTripsDb(), await getViewerId()),
);

/** The deleted trips that the signed-in user owns and can restore. */
export async function getDeletedTrips(): Promise<DeletedTrip[]> {
  const viewerId = await getViewerId();
  return viewerId === null ? [] : readDeletedTrips(getTripsDb(), viewerId);
}

/** The trip at the path `/<id>`, when the signed-in user is a member of it. */
export async function getTrip(id: string): Promise<ViewedTrip | undefined> {
  return (await getTrips()).find((viewed) => viewed.id === id);
}

/** The locations of the places in a trip of the signed-in user. `trip` can be the newest document or an older one. */
export async function getTripLocations(
  tripId: string,
  trip: Trip,
): Promise<TripLocations> {
  const viewerId = await getViewerId();
  return viewerId === null
    ? {}
    : locateTrip(getTripsDb(), viewerId, tripId, trip);
}
