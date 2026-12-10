import type { LatLng } from "./types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Google allows storing coordinates for 30 days at most. The daily cron
 * clears them after 29 days (`trips_expire_place_locations`), and a viewer
 * does not use coordinates older than that either.
 */
const LOCATION_KEEP_MS = 29 * DAY_MS;
const MISSING_RETRY_MS = DAY_MS;

export interface PlaceRow {
  query: string;
  placeId: string | null;
  lat: number | null;
  lng: number | null;
  locatedAt: Date | null;
  searchedAt: Date;
}

/** What to do with one query of a trip, from its row. */
export type PlaceStep =
  | { kind: "located"; location: LatLng }
  /** Google did not know it within the last day. */
  | { kind: "missing" }
  /** No row, or Google did not know it at least a day ago. */
  | { kind: "search" }
  /** Known, but its coordinates are gone or too old to use. */
  | { kind: "refresh"; placeId: string };

export function planPlace(row: PlaceRow | undefined, now: Date): PlaceStep {
  if (!row) return { kind: "search" };
  if (row.placeId === null) {
    return now.getTime() - row.searchedAt.getTime() < MISSING_RETRY_MS
      ? { kind: "missing" }
      : { kind: "search" };
  }
  if (
    row.lat !== null &&
    row.lng !== null &&
    row.locatedAt !== null &&
    now.getTime() - row.locatedAt.getTime() < LOCATION_KEEP_MS
  ) {
    return { kind: "located", location: { lat: row.lat, lng: row.lng } };
  }
  return { kind: "refresh", placeId: row.placeId };
}
