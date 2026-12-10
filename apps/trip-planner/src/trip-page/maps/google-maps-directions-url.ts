import type { TravelMode } from "@/trips/types";

/**
 * A link that opens Google Maps with the directions already loaded. Without
 * `origin`, Maps starts from the device's current location. A link usually has
 * one origin and one destination, which takes the user straight to the next
 * leg. Pass `waypoints` when one navigation should go through stops on the way
 * (e.g. rest stops on a long drive); the user can skip each in Maps.
 */
export function googleMapsDirectionsUrl({
  origin,
  destination,
  waypoints = [],
  mode = "driving",
}: {
  origin?: string;
  destination: string;
  waypoints?: string[];
  mode?: TravelMode;
}) {
  const params = new URLSearchParams({ api: "1", travelmode: mode });
  if (origin) params.set("origin", origin);
  params.set("destination", destination);
  if (waypoints.length > 0) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
