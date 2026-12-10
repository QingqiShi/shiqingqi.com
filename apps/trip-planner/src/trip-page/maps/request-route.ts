import type { LatLng } from "#src/places/types.ts";
import type { TravelMode } from "#src/trips/types.ts";
import { loadGoogleMaps } from "./load-google-maps.ts";

/** A stop of a route: a location that Google found, or the text of the stop from the trip. */
type RouteStop = LatLng | string;

export interface Route {
  path: LatLng[];
  /** The travel time and distance, as Google words them. */
  summary: string | null;
}

/** The routes found during this visit. They are not stored longer, because Google does not let a client store them. */
const routes = new Map<string, Promise<Route | null>>();

const GOOGLE_MODE = {
  driving: "DRIVING",
  transit: "TRANSIT",
  walking: "WALKING",
} as const satisfies Record<TravelMode, string>;

async function computeRoute(
  stops: RouteStop[],
  mode: TravelMode,
): Promise<Route | null> {
  const origin = stops.at(0);
  const destination = stops.at(-1);
  if (origin === undefined || destination === undefined) return null;
  await loadGoogleMaps();
  const { Route: GoogleRoute } = await google.maps.importLibrary("routes");
  const { routes: found } = await GoogleRoute.computeRoutes({
    origin,
    destination,
    intermediates: stops.slice(1, -1).map((location) => ({ location })),
    travelMode: GOOGLE_MODE[mode],
    fields: ["path", "localizedValues"],
  });
  const route = found?.at(0);
  if (!route?.path || route.path.length === 0) return null;
  const { duration, distance } = route.localizedValues ?? {};
  return {
    path: route.path.map(({ lat, lng }) => ({ lat, lng })),
    summary: [duration, distance].filter(Boolean).join(" · ") || null,
  };
}

/**
 * Google's transit routes take no intermediate stops, so each hop is requested
 * as a route of its own. The time depends on when Google is asked, so the
 * route has no summary.
 */
async function computeTransitRoute(stops: RouteStop[]): Promise<Route | null> {
  const hops = await Promise.all(
    stops
      .slice(1)
      .map((stop, index) => computeRoute([stops[index], stop], "transit")),
  );
  const found = hops.filter((hop) => hop !== null);
  if (found.length < hops.length) return null;
  return { path: found.flatMap((hop) => hop.path), summary: null };
}

/**
 * The route through the stops, in order, or null when Google has none. It
 * rejects when the request to Google fails. Each route is requested once per
 * visit; a request that failed can be repeated.
 */
export function requestRoute(
  stops: RouteStop[],
  mode: TravelMode,
): Promise<Route | null> {
  const key = JSON.stringify([mode, stops]);
  const known = routes.get(key);
  if (known) return known;
  const request =
    mode === "transit" ? computeTransitRoute(stops) : computeRoute(stops, mode);
  routes.set(key, request);
  request.catch(() => {
    routes.delete(key);
  });
  return request;
}
