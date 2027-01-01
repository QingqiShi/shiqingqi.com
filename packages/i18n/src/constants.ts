export const LOCALE_COOKIE_NAME = "NEXT_LOCALE";
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 31536000; // 1 year

/**
 * A service worker sets this on the request that it sends for a page load. The
 * browser gives that request the `Sec-Fetch-Dest` of a fetch.
 */
export const PAGE_LOAD_HEADER = "X-Page-Load";
