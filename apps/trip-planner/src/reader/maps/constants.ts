/**
 * Public Google Maps key, for the Maps JavaScript API, Places API (New) and
 * the Routes API (the maps, from the browser), and the Embed API (the fallback
 * of the route maps). It ships in the page, so it is *meant* to be public —
 * restrict it by HTTP referrer and to those four APIs in Google Cloud. The env
 * var keeps its older name.
 *
 * Only a production deployment on Vercel uses it: Google bills every search,
 * and each fresh browser of a local server, an e2e run or a preview searches
 * every place of the trip again. Elsewhere the maps are hidden and the app
 * falls back to deep-links, even when the key is set.
 */
export const GOOGLE_MAPS_KEY =
  process.env.NEXT_PUBLIC_VERCEL_ENV === "production"
    ? process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY
    : undefined;

/** Whether maps can render (a production deployment with a key). */
export const googleMapsEnabled = Boolean(GOOGLE_MAPS_KEY);

export const EMBED_BASE = "https://www.google.com/maps/embed/v1";

/** Both Google APIs cap how many waypoints one route may carry; stay well under. */
export const MAX_ROUTE_WAYPOINTS = 10;
