import { defaultCache } from "@serwist/next/worker";
import { withLocaleRobustPageCaching } from "@tuja/pwa-runtime-caching/with-locale-robust-page-caching";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { CacheFirst, ExpirationPlugin, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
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
    ...withLocaleRobustPageCaching(defaultCache),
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
