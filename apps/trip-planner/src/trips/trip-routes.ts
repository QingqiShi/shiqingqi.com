import "server-only";
import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getTripsDb } from "#src/db/get-trips-db.ts";
import { locateTrip } from "#src/places/locate-trip.ts";
import { newTripSchema } from "./ops/new-trip.ts";
import { opSchema } from "./ops/op-schema.ts";
import { readTrips } from "./read-trips.ts";
import { writeTrips } from "./write-trips.ts";

const STATUS_CODES = {
  applied: 200,
  conflict: 409,
  denied: 422,
  not_found: 404,
} as const;

const createTrip = signedInRoute(newTripSchema, async (userId, input) => {
  const tripId = await writeTrips.create(getTripsDb(), userId, input);
  return json({ tripId }, 201);
});

const changeTrip = signedInRoute(
  z.object({ tripId: z.uuid(), ops: z.array(z.unknown()).min(1) }),
  async (userId, { tripId, ops }) => {
    const parsed = z.array(opSchema).safeParse(ops);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      const [index, ...path] = issue.path;
      return json(
        {
          status: "denied",
          index,
          reason:
            path.length > 0
              ? `${path.join(".")}: ${issue.message}`
              : issue.message,
        },
        STATUS_CODES.denied,
      );
    }
    const db = getTripsDb();
    const result = await writeTrips.change(db, userId, tripId, parsed.data);
    if (result.status !== "applied") {
      return json(result, STATUS_CODES[result.status]);
    }
    const locations = await locateTrip(db, userId, tripId, result.trip);
    return json({ ...result, locations }, STATUS_CODES.applied);
  },
);

/** The newest revision of a trip, with the locations of its places, for a member of it. Any other user gets the same answer as for a trip that does not exist. */
const readTrip = signedInRoute(
  z.object({ tripId: z.uuid() }),
  async (userId, { tripId }) => {
    const db = getTripsDb();
    const viewed = (await readTrips(db, userId)).find(
      (each) => each.id === tripId,
    );
    if (!viewed) return json({ error: "not_found" }, STATUS_CODES.not_found);
    const locations = await locateTrip(db, userId, tripId, viewed.trip);
    return json({ trip: viewed.trip, locations });
  },
);

const deleteTrip = signedInRoute(
  z.object({ tripId: z.uuid() }),
  async (userId, { tripId }) => {
    const deleted = await writeTrips.remove(getTripsDb(), userId, tripId);
    return deleted
      ? json({ ok: true })
      : json({ error: "not_found" }, STATUS_CODES.not_found);
  },
);

const undeleteTrip = signedInRoute(
  z.object({ tripId: z.uuid() }),
  async (userId, { tripId }) => {
    const restored = await writeTrips.undelete(getTripsDb(), userId, tripId);
    return restored
      ? json({ ok: true })
      : json({ error: "not_found" }, STATUS_CODES.not_found);
  },
);

export const tripRoutes = {
  createTrip,
  readTrip,
  changeTrip,
  deleteTrip,
  undeleteTrip,
};
