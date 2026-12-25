import { defaultCache } from "@serwist/next/worker";
import { withLocaleRobustPageCaching } from "@tuja/pwa-runtime-caching/with-locale-robust-page-caching";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";
import { FINANCE_PAGES_CACHE } from "#src/pwa/runtime-caching/finance-pages-cache.ts";
import { FINANCE_REPORTS_CACHE } from "#src/pwa/runtime-caching/finance-reports-cache.ts";
import { financeRuntimeCaching } from "#src/pwa/runtime-caching/finance-runtime-caching.ts";
import { isFinancePrecacheMessage } from "#src/pwa/runtime-caching/is-finance-precache-message.ts";
import { precacheFinancePages } from "#src/pwa/runtime-caching/precache-finance-pages.ts";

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
    ...financeRuntimeCaching,
    ...withLocaleRobustPageCaching(defaultCache),
  ],
});

serwist.addEventListeners();

// A stored Finance page refers to the script chunks of the build that made it,
// and a stored Report has the data shape of that build. A new worker arrives
// with a new build, so it deletes the pages and Reports of the old build.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches.delete(FINANCE_PAGES_CACHE),
      caches.delete(FINANCE_REPORTS_CACHE),
    ]),
  );
});

self.addEventListener("message", (event) => {
  if (!isFinancePrecacheMessage(event.data)) return;
  event.waitUntil(
    Promise.all([
      // `clientsClaim` runs once, when this worker becomes active. It can miss
      // a page that is loading at that moment, and that page then sends its
      // requests past this worker, so no Report it opens is stored.
      self.clients.claim(),
      precacheFinancePages(event.data.paths, {
        origin: self.location.origin,
        cacheStorage: caches,
        fetch: (input, init) => fetch(input, init),
      }),
    ]),
  );
});
