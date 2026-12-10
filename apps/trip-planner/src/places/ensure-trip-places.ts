import { mapLimited } from "@tuja/concurrency/map-limited";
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

/** An item that this call searched for by its query, with Google's answer. Leg stops are not reported. */
export type SearchedPlace = { name: string; query: string } & (
  | { foundAt: string }
  | { notFound: true }
  /** Google could not be reached, so nothing is stored. */
  | { notLocated: true }
);

export interface EnsuredPlaces {
  locations: TripLocations;
  searched: SearchedPlace[];
  /** The lookups still running when `waitMs` ran out. Each saves its row when it finishes. */
  rest: Promise<void> | null;
}

/** Google's answer for a query, or null when Google could not be reached. */
type Looked = { row: PlaceRow; address?: string } | null;

type LookupStep = Extract<PlaceStep, { kind: "search" | "refresh" }>;

interface Job {
  query: string;
  about: PlaceQuery;
  step: LookupStep;
}

interface Options {
  /** How long to wait for Google, in milliseconds. Lookups still running after that continue in `rest`. Without `waitMs`, every lookup is awaited. */
  waitMs?: number;
  google?: GooglePlaces | null;
}

/** The lookups this server instance is running, keyed by trip and query, so that simultaneous calls ask Google once. */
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

function logFailure(error: unknown) {
  console.error("Could not save the locations of a trip's places.", error);
}

/**
 * Makes sure that the trips database holds the location of each place of the
 * trip, acting as the user, who must be a member of the trip. It looks up a
 * query once for all readers when the query has no row, has coordinates that
 * are too old, or is a place that Google did not know at least a day ago. A
 * failed lookup stores nothing, and the next call tries again. Rows of
 * queries that left the trip stay, for the trip's older revisions. It never
 * throws.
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
    console.error("Could not read the locations of a trip's places.", error);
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
  const all = mapLimited(jobs, MAX_RUNNING, async (job, index) => {
    results[index] = await lookUpOnce(google, tripId, job, language);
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
