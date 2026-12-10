import type { NavLeg, TravelMode } from "@/trips/types";

/**
 * The travel mode of the day's overview route: driving when the day has a
 * driving leg (the road-trip days), walking otherwise, since a city day without
 * a car is better drawn on foot. Transit would not do: it takes no waypoints,
 * and the overview chains the day's stops as waypoints. Walking also routes
 * through pedestrian-only stops (e.g. Tate Modern), which a driving route
 * rejects.
 */
export function dayRouteMode(legs: NavLeg[]): TravelMode {
  return legs.some((leg) => (leg.mode ?? "driving") === "driving")
    ? "driving"
    : "walking";
}
