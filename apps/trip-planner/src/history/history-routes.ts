import "server-only";
import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getTripsDb } from "#src/db/get-trips-db.ts";
import { locateAfterResponse } from "#src/places/locate-trip.ts";
import { tripHistory } from "./trip-history.ts";

const STATUS_CODES = {
  restored: 200,
  conflict: 409,
  denied: 422,
  not_found: 404,
} as const;

const revision = z.number().int().min(1);

const restoreRevision = signedInRoute(
  z.strictObject({
    tripId: z.uuid(),
    revision,
    /** The newest revision when the user read the trip. */
    seen: z.strictObject({ revision, stamp: z.string().min(1) }),
  }),
  async (userId, { tripId, revision: from, seen }) => {
    const db = getTripsDb();
    const read = await tripHistory.read(db, userId, tripId, from);
    if (!read) return json({ status: "not_found" }, STATUS_CODES.not_found);
    // A revision that this build cannot read would break the trip page.
    if (!read.revision.trip) {
      return json({ status: "denied" }, STATUS_CODES.denied);
    }
    const result = await tripHistory.restore(db, userId, tripId, seen, from);
    if (result.status === "restored") {
      locateAfterResponse(db, userId, tripId, read.revision.trip);
    }
    return json(result, STATUS_CODES[result.status]);
  },
);

export const historyRoutes = { restoreRevision };
