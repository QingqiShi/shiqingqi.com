export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * The location of each place of a trip, keyed by the query that finds it: a
 * point, or null when Google does not know the place. A query that is
 * missing has not been looked up yet.
 */
export type TripLocations = Record<string, LatLng | null>;
