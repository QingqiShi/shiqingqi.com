import { eq, sql } from "drizzle-orm";
import "server-only";
import { tripPlaces } from "#src/db/schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import type { Trip } from "#src/trips/types.ts";
import { getGooglePlaces, type GooglePlaces } from "./google-places.ts";
import { planPlace, type PlaceRow, type PlaceStep } from "./plan-place.ts";
import { tripPlaceQueries, type PlaceQuery } from "./trip-place-queries.ts";
import type { LatLng, TripLocations } from "./types.ts";

const MAX_RUNNING = 8;

/** A query of an item that this call looked up by its text, and what Google said. A stop of a leg is not one. */
export type SearchedPlace = { name: string; query: string } & (
  | { foundAt: string }
  | { notFound: true }
  /** Google could not be reached, so nothing is stored. */
  | { notLocated: true }
);

export interface EnsuredPlaces {
  locations: TripLocations;
  searched: SearchedPlace[];
  /** The lookups that were still running at `waitMs`; each saves its row when it ends. */
  rest: Promise<void> | null;
}

/** What Google said about a query, or null when it could not be reached. */
type Looked = { row: PlaceRow; address?: string } | null;

type LookupStep = Extract<PlaceStep, { kind: "search" | "refresh" }>;

interface Job {
  query: string;
  about: PlaceQuery;
  step: LookupStep;
}

interface Options {
  /** How long to wait for Google. The lookups not done by then go on in `rest`. Without it, all are awaited. */
  waitMs?: number;
  google?: GooglePlaces | null;
}

/** The lookups that this instance is running, by trip and query, so that calls at the same time ask Google once. */
const running = new Map<string, Promise<Looked>>();

async function lookUp(
  google: GooglePlaces,
  query: string,
  step: LookupStep,
  withAddress: boolean,
  language: string,
): Promise<Looked> {
  const located = (placeId: string, { lat, lng }: LatLng): PlaceRow => {
    const at = new Date();
    return { query, placeId, lat, lng, locatedAt: at, searchedAt: at };
  };
  try {
    if (step.kind === "refresh") {
      const details = await google.details(step.placeId, {
        withAddress: false,
        language,
      });
      if (details) return { row: located(step.placeId, details) };
    }
    const placeId = await google.searchId(query);
    if (placeId === null) {
      return {
        row: {
          query,
          placeId: null,
          lat: null,
          lng: null,
          locatedAt: null,
          searchedAt: new Date(),
        },
      };
    }
    const details = await google.details(placeId, { withAddress, language });
    if (!details) throw new Error("Google gave an id that it does not know.");
    return {
      row: located(placeId, details),
      address: details.formattedAddress,
    };
  } catch {
    return null;
  }
}

function lookUpOnce(
  google: GooglePlaces,
  tripId: string,
  { query, about, step }: Job,
  language: string,
): Promise<Looked> {
  const key = `${tripId}\n${query}`;
  const started = running.get(key);
  if (started) return started;
  const reports = step.kind === "search" && !about.isStop;
  const looked = lookUp(google, query, step, reports, language).finally(() =>
    running.delete(key),
  );
  running.set(key, looked);
  return looked;
}

function searchedOf(
  { query, about, step }: Job,
  looked: Looked,
): SearchedPlace | null {
  if (step.kind !== "search" || about.isStop) return null;
  const { name } = about;
  if (!looked) return { name, query, notLocated: true };
  if (looked.row.placeId === null) return { name, query, notFound: true };
  return { name, query, foundAt: looked.address ?? "" };
}

async function save(
  db: TripsDb,
  userId: string,
  tripId: string,
  rows: PlaceRow[],
): Promise<void> {
  if (rows.length === 0) return;
  await asViewer(db, userId, (tx) =>
    tx
      .insert(tripPlaces)
      .values(rows.map((row) => ({ tripId, ...row })))
      .onConflictDoUpdate({
        target: [tripPlaces.tripId, tripPlaces.query],
        set: {
          placeId: sql`excluded.place_id`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          locatedAt: sql`excluded.located_at`,
          searchedAt: sql`excluded.searched_at`,
        },
      }),
  );
}

/** Runs `run` for each index below `count`, at most `MAX_RUNNING` at a time. */
function runAll(
  count: number,
  run: (index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < count) await run(next++);
  };
  return Promise.all(
    Array.from({ length: Math.min(MAX_RUNNING, count) }, worker),
  ).then(() => undefined);
}

function logFailure(error: unknown) {
  console.error("Could not save where the places of a trip are.", error);
}

/**
 * Makes sure that the trips database knows where each place of the trip is,
 * as the user, who must be a member of the trip. It looks up each query once
 * for every reader: one with no row, coordinates that are too old, and a
 * place that Google did not know a day or more ago. A failed lookup stores
 * nothing and is tried again on the next call. Rows of queries that left
 * the trip stay, for its older versions. It never throws.
 */
export async function ensureTripPlaces(
  db: TripsDb,
  userId: string,
  tripId: string,
  trip: Trip,
  options: Options = {},
): Promise<EnsuredPlaces> {
  const google =
    options.google === undefined ? getGooglePlaces() : options.google;
  const queries = tripPlaceQueries(trip);
  const locations: TripLocations = {};
  if (queries.size === 0) return { locations, searched: [], rest: null };

  let rows: PlaceRow[];
  try {
    rows = await asViewer(db, userId, (tx) =>
      tx
        .select({
          query: tripPlaces.query,
          placeId: tripPlaces.placeId,
          lat: tripPlaces.lat,
          lng: tripPlaces.lng,
          locatedAt: tripPlaces.locatedAt,
          searchedAt: tripPlaces.searchedAt,
        })
        .from(tripPlaces)
        .where(eq(tripPlaces.tripId, tripId)),
    );
  } catch (error) {
    console.error("Could not read where the places of a trip are.", error);
    return { locations, searched: [], rest: null };
  }
  const rowOf = new Map(rows.map((row) => [row.query, row]));
  const startedAt = new Date();
  const jobs: Job[] = [];
  for (const [query, about] of queries) {
    const step = planPlace(rowOf.get(query), startedAt);
    if (step.kind === "located") locations[query] = step.location;
    else if (step.kind === "missing") locations[query] = null;
    else jobs.push({ query, about, step });
  }
  if (!google || jobs.length === 0) {
    return { locations, searched: [], rest: null };
  }

  const language = trip.language === "zh" ? "zh-CN" : "en";
  const results: (Looked | undefined)[] = jobs.map(() => undefined);
  const all = runAll(jobs.length, async (index) => {
    results[index] = await lookUpOnce(google, tripId, jobs[index], language);
  });
  if (options.waitMs === undefined) {
    await all;
  } else {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      all,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, options.waitMs);
      }),
    ]);
    clearTimeout(timer);
  }
  const answered = [...results];

  const searched: SearchedPlace[] = [];
  const saved: PlaceRow[] = [];
  answered.forEach((looked, index) => {
    if (looked === undefined) return;
    const report = searchedOf(jobs[index], looked);
    if (report) searched.push(report);
    if (!looked) return;
    saved.push(looked.row);
    const { lat, lng } = looked.row;
    locations[jobs[index].query] =
      lat === null || lng === null ? null : { lat, lng };
  });
  await save(db, userId, tripId, saved).catch(logFailure);
  return {
    locations,
    searched,
    rest: answered.includes(undefined)
      ? all
          .then(() =>
            save(
              db,
              userId,
              tripId,
              results.flatMap((looked, index) =>
                answered[index] === undefined && looked ? [looked.row] : [],
              ),
            ),
          )
          .catch(logFailure)
      : null,
  };
}
