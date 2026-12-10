import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import { users } from "#src/db/auth-schema.ts";
import { schema, tripPlaces } from "#src/db/schema.ts";
import { TRIPS_MIGRATIONS_FOLDER } from "#src/db/trips-migrations-folder.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import { readTrips } from "#src/trips/read-trips.ts";
import type { Trip } from "#src/trips/types.ts";
import { writeTrips } from "#src/trips/write-trips.ts";
import { ensureTripPlaces } from "./ensure-trip-places.ts";
import { expireLocations } from "./expire-locations.ts";
import type { GooglePlaces } from "./google-places.ts";

let client: PGlite;
let db: TripsDb;

beforeAll(async () => {
  client = await PGlite.create();
  db = drizzle({ client, schema });
  await migrate(drizzle({ client }), {
    migrationsFolder: TRIPS_MIGRATIONS_FOLDER,
  });
});

afterAll(() => client.close());

async function addUser() {
  const [{ id }] = await db
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      email: `${crypto.randomUUID()}@example.com`,
    })
    .returning({ id: users.id });
  return id;
}

/** A trip of the user, with these places on its first day. */
async function tripWith(userId: string, names: string[]) {
  const tripId = await writeTrips.create(db, userId, {
    title: "Lisbon",
    firstDate: "2027-04-10",
    days: 1,
    timeZone: "Europe/Lisbon",
    language: "en",
  });
  const viewed = (await readTrips(db, userId)).find(({ id }) => id === tripId);
  if (!viewed) throw new Error("The trip is not there.");
  const [day] = viewed.trip.days;
  const trip: Trip = {
    ...viewed.trip,
    days: [
      {
        ...day,
        places: names.map((name, index) => ({
          id: `place-${String(index)}`,
          name,
          query: name,
        })),
      },
    ],
  };
  return { tripId, trip };
}

/** Google, as the tests need it: "Nowhere" is unknown, and "Offline" cannot be asked. */
function fakeGoogle() {
  const searched: string[] = [];
  const google: GooglePlaces = {
    searchId(query) {
      searched.push(query);
      if (query === "Offline") return Promise.reject(new Error("offline"));
      return Promise.resolve(query === "Nowhere" ? null : `id:${query}`);
    },
    details(placeId, { withAddress }) {
      return Promise.resolve({
        lat: 38.7,
        lng: -9.1,
        ...(withAddress && { formattedAddress: `Address of ${placeId}` }),
      });
    },
  };
  return { google, searched };
}

function rowsOf(tripId: string) {
  return db
    .select({ query: tripPlaces.query, placeId: tripPlaces.placeId })
    .from(tripPlaces)
    .where(eq(tripPlaces.tripId, tripId))
    .orderBy(tripPlaces.query);
}

it("looks each place up once, stores a found and an unknown place, and nothing when Google cannot be asked", async () => {
  const owner = await addUser();
  const { tripId, trip } = await tripWith(owner, [
    "Belém Tower",
    "Nowhere",
    "Offline",
  ]);
  const { google, searched } = fakeGoogle();

  const first = await ensureTripPlaces(db, owner, tripId, trip, { google });

  expect(first.locations).toEqual({
    "Belém Tower": { lat: 38.7, lng: -9.1 },
    Nowhere: null,
  });
  expect(first.searched).toEqual([
    {
      name: "Belém Tower",
      query: "Belém Tower",
      foundAt: "Address of id:Belém Tower",
    },
    { name: "Nowhere", query: "Nowhere", notFound: true },
    { name: "Offline", query: "Offline", notLocated: true },
  ]);
  expect(await rowsOf(tripId)).toEqual([
    { query: "Belém Tower", placeId: "id:Belém Tower" },
    { query: "Nowhere", placeId: null },
  ]);

  const second = await ensureTripPlaces(db, owner, tripId, trip, { google });
  expect(second.locations).toEqual(first.locations);
  expect(searched).toEqual(["Belém Tower", "Nowhere", "Offline", "Offline"]);
});

it("asks Google once for a place that two viewers locate at the same time, and tells both", async () => {
  const owner = await addUser();
  const { tripId, trip } = await tripWith(owner, ["Belém Tower"]);
  const { google: answers, searched } = fakeGoogle();
  const gate = Promise.withResolvers<undefined>();
  const google: GooglePlaces = {
    searchId: (query) => gate.promise.then(() => answers.searchId(query)),
    details: answers.details,
  };

  const both = Promise.all([
    ensureTripPlaces(db, owner, tripId, trip, { google }),
    ensureTripPlaces(db, owner, tripId, trip, { google }),
  ]);
  await new Promise((resolve) => setTimeout(resolve, 100));
  gate.resolve(undefined);
  const [first, second] = await both;

  expect(searched).toEqual(["Belém Tower"]);
  expect(first.searched).toEqual([
    {
      name: "Belém Tower",
      query: "Belém Tower",
      foundAt: "Address of id:Belém Tower",
    },
  ]);
  expect(second.searched).toEqual(first.searched);
  expect(second.locations).toEqual(first.locations);
});

it("lets only the members of a trip read and write its places", async () => {
  const owner = await addUser();
  const stranger = await addUser();
  const { tripId, trip } = await tripWith(owner, ["Belém Tower"]);
  await ensureTripPlaces(db, owner, tripId, trip, {
    google: fakeGoogle().google,
  });

  const seen = await asViewer(db, stranger, (tx) =>
    tx.select().from(tripPlaces).where(eq(tripPlaces.tripId, tripId)),
  );
  expect(seen).toEqual([]);
  const changed = await asViewer(db, stranger, (tx) =>
    tx
      .update(tripPlaces)
      .set({ placeId: "id:elsewhere" })
      .where(eq(tripPlaces.tripId, tripId))
      .returning({ query: tripPlaces.query }),
  );
  expect(changed).toEqual([]);
  const deleted = await asViewer(db, stranger, (tx) =>
    tx
      .delete(tripPlaces)
      .where(eq(tripPlaces.tripId, tripId))
      .returning({ query: tripPlaces.query }),
  );
  expect(deleted).toEqual([]);
  await expect(
    asViewer(db, stranger, (tx) =>
      tx
        .insert(tripPlaces)
        .values({ tripId, query: "Trap", searchedAt: new Date() }),
    ),
  ).rejects.toThrow();

  expect(await rowsOf(tripId)).toEqual([
    { query: "Belém Tower", placeId: "id:Belém Tower" },
  ]);
});

it("clears coordinates 29 days old every day, and keeps the place id that finds them again", async () => {
  const owner = await addUser();
  const { tripId, trip } = await tripWith(owner, ["Belém Tower", "Carmo"]);
  await ensureTripPlaces(db, owner, tripId, trip, {
    google: fakeGoogle().google,
  });
  await db.execute(
    sql`update trip_places set located_at = clock_timestamp() - interval '29 days' where trip_id = ${tripId} and query = 'Carmo'`,
  );

  expect(await expireLocations(db)).toBe(1);

  const rows = await db
    .select({
      query: tripPlaces.query,
      placeId: tripPlaces.placeId,
      lat: tripPlaces.lat,
    })
    .from(tripPlaces)
    .where(eq(tripPlaces.tripId, tripId))
    .orderBy(tripPlaces.query);
  expect(rows).toEqual([
    { query: "Belém Tower", placeId: "id:Belém Tower", lat: 38.7 },
    { query: "Carmo", placeId: "id:Carmo", lat: null },
  ]);
});
