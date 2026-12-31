import { defaultCache, PAGES_CACHE_NAME } from "@serwist/next/worker";
import { withLocaleRobustPageCaching } from "@tuja/pwa-runtime-caching/with-locale-robust-page-caching";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import {
  CacheFirst,
  disableNavigationPreload,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
} from "serwist";
import { RECORDINGS_ORIGIN } from "#src/recordings-origin.ts";
import { freshPageLoad } from "./fresh-page-load.ts";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// Safari answers a preload from its HTTP cache when it reopens a tab, and a
// reload does not replace that copy. Without this call, the registration keeps
// the preload that an earlier worker turned on.
disableNavigationPreload();

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  runtimeCaching: [
    // Safari asks for a video in parts, and a stored copy cannot answer that.
    {
      matcher: ({ url }) => url.origin === RECORDINGS_ORIGIN,
      handler: new NetworkOnly(),
    },
    // The URL of each of these files changes with its content, so a copy never
    // goes stale. The rules of `defaultCache` would drop a page's code after
    // one day.
    {
      matcher: ({ sameOrigin, url: { pathname } }) =>
        sameOrigin &&
        (pathname.startsWith("/_next/static/") ||
          pathname.startsWith("/fonts/")),
      handler: new CacheFirst({
        cacheName: "immutable-assets",
        plugins: [
          new ExpirationPlugin({
            maxEntries: 256,
            maxAgeSeconds: 30 * 24 * 60 * 60,
            maxAgeFrom: "last-used",
          }),
        ],
      }),
    },
    ...withLocaleRobustPageCaching([
      {
        matcher: ({ request, sameOrigin, url: { pathname } }) =>
          sameOrigin &&
          request.mode === "navigate" &&
          !pathname.startsWith("/api/"),
        handler: new NetworkFirst({
          cacheName: PAGES_CACHE_NAME.html,
          plugins: [
            new ExpirationPlugin({
              maxEntries: 32,
              maxAgeSeconds: 24 * 60 * 60,
            }),
            freshPageLoad,
          ],
        }),
      },
      ...defaultCache,
    ]),
  ],
});

serwist.addEventListeners();

// Finance moved to its own origin. Remove the Finance pages and Reports that
// it stored on this origin before the move.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches.delete("finance-pages"),
      caches.delete("finance-reports"),
    ]),
  );
});
