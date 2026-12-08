export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * Where the places of a trip are, by the text that finds each one: a point,
 * or null for a place that Google does not know. A query that is not here
 * has not been located yet.
 */
export type TripLocations = Record<string, LatLng | null>;
