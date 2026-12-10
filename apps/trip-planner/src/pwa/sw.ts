import { defaultCache } from "@serwist/next/worker";
import { withLocaleRobustPageCaching } from "@tuja/pwa-runtime-caching/with-locale-robust-page-caching";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// defaultCache keeps the last network-first copy of each visited page (HTML
// and RSC payloads) plus all static assets, so a trip that a visitor has
// opened once can be read offline. Checklist ticks live in localStorage.
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: withLocaleRobustPageCaching(defaultCache),
  // The build precaches the offline page of each locale at its prefixed URL.
  // The first entry that matches the request and is in the precache wins.
  fallbacks: {
    entries: [
      {
        url: "/zh/~offline",
        matcher({ request }) {
          return (
            request.destination === "document" &&
            /^\/zh(?:\/|$)/.test(new URL(request.url).pathname)
          );
        },
      },
      {
        url: "/en/~offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();
