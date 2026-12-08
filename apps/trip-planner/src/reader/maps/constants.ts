/**
 * Public Google Maps key, for the Maps JavaScript API and the Routes API (the
 * maps, from the browser), and the Embed API (the fallback of the route maps).
 * It ships in the page, so it is *meant* to be public — restrict it by HTTP
 * referrer and to those three APIs in Google Cloud. The places themselves are
 * found by the server, with `TRIPS_GOOGLE_PLACES_KEY`. The env var keeps its
 * older name. When unset, the maps are hidden and the app falls back to
 * deep-links.
 */
export const GOOGLE_MAPS_KEY =
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY;

/** Whether maps can render (a key is configured). */
export const googleMapsEnabled = Boolean(GOOGLE_MAPS_KEY);

export const EMBED_BASE = "https://www.google.com/maps/embed/v1";

/** Both Google APIs cap how many waypoints one route may carry; stay well under. */
export const MAX_ROUTE_WAYPOINTS = 10;
