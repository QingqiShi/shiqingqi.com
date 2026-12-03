import type { TravelMode } from "#src/trips/types.ts";
import { loadGoogleMaps } from "./load-google-maps.ts";
import type { LatLng } from "./trip-pin-sources.ts";

/** Where a route goes: the place that Google found, or the words of the trip. */
type RouteStop = LatLng | string;

export interface Route {
  path: LatLng[];
  /** How long and how far, in the words of Google. */
  summary: string | null;
}

/** The routes of this visit. Google does not let a client store them. */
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
 * Google takes no stops on the way of a transit route, so each hop is a route
 * of its own. Its time depends on when Google is asked, so it has no summary.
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
 * The route through the stops, in order, or null when Google knows none. It
 * rejects when Google could not be asked. Each route is asked for once per
 * visit; one that failed can be asked for again.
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
