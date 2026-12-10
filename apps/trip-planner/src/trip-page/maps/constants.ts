/**
 * The public Google Maps key. The browser uses it for the Maps JavaScript API
 * and the Routes API (the maps) and for the Embed API (the fallback of the
 * route maps). It ships in the page, so it is meant to be public: restrict it
 * by HTTP referrer and to those three APIs in Google Cloud. The server finds
 * the places with a different key, `TRIPS_GOOGLE_PLACES_KEY`. This key's env
 * var keeps its older name. When it is unset, the maps are hidden and the app
 * links to Google Maps instead.
 */
export const GOOGLE_MAPS_KEY =
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY;

/** Whether the maps can render, which takes a key. */
export const googleMapsEnabled = Boolean(GOOGLE_MAPS_KEY);

export const EMBED_BASE = "https://www.google.com/maps/embed/v1";

/** Both Google APIs cap the waypoints of one route; this stays well under the cap. */
export const MAX_ROUTE_WAYPOINTS = 10;
