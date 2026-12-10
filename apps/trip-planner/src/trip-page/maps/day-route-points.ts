import type { NavLeg } from "@/trips/types";

/**
 * Turns the legs of a day into one ordered list of stops for the overview
 * route. A leg without `from` (it starts at the current location) starts where
 * the previous leg ended, and a stop equal to the one before it is dropped. So
 * N17→Gatwick followed by Gatwick→Cambridge gives [N17, Gatwick, Cambridge].
 */
export function dayRoutePoints(legs: NavLeg[]) {
  const points: string[] = [];
  for (const leg of legs) {
    const last = points.at(-1);
    const from = leg.from ?? last;
    if (from && from !== last) points.push(from);
    for (const waypoint of leg.waypoints ?? []) {
      if (waypoint !== points.at(-1)) points.push(waypoint);
    }
    if (leg.to !== points.at(-1)) points.push(leg.to);
  }
  return points;
}
