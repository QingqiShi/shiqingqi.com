import "server-only";
import { getTripsDb } from "#src/db/get-trips-db.ts";
import { getViewerId } from "#src/trips/get-trips.ts";
import { tripHistory } from "./trip-history.ts";

/** The history of a trip for the pages, as the signed-in user: null when the user cannot change the trip. */
export const getHistory = {
  /** The revisions of the trip, newest first. */
  async revisions(tripId: string) {
    const viewerId = await getViewerId();
    if (viewerId === null) return null;
    return tripHistory.list(getTripsDb(), viewerId, tripId);
  },

  /** One revision of the trip, together with the newest revision. */
  async revision(tripId: string, revision: number) {
    const viewerId = await getViewerId();
    if (viewerId === null) return null;
    return tripHistory.read(getTripsDb(), viewerId, tripId, revision);
  },
};
