"use client";

import {
  SerwistProvider as BaseSerwistProvider,
  useSerwist,
} from "@serwist/next/react";
import { DEV } from "esm-env";
import { useEffect, type ReactNode } from "react";

// A remount of the [locale] tree (for example a locale switch) runs the effect
// again while `window.serwist` stays the same. Serwist's own guard against
// registering twice exists only in development builds.
let registered = false;

function ServiceWorkerRegistrar() {
  const { serwist } = useSerwist();

  useEffect(() => {
    if (!serwist || registered) return;
    registered = true;
    serwist.register().catch((error: unknown) => {
      console.warn("Service worker registration failed:", error);
    });
  }, [serwist]);

  return null;
}

/**
 * Serwist provider that also registers the service worker.
 *
 * Registration is manual (`register={false}` plus the registrar above). When
 * the `/sw.js` fetch is rejected, the registrar catches it, so it does not
 * become an unhandled rejection that each browser words differently. The
 * catch only logs: a failed registration needs no action, because that page
 * load misses offline caching and nothing else breaks. This component holds
 * both parts so that they stay together.
 */
export function SerwistProvider({ children }: { children: ReactNode }) {
  return (
    <BaseSerwistProvider
      swUrl="/sw.js"
      register={false}
      disable={DEV}
      // The runtime caching in sw.ts (defaultCache and
      // withLocaleRobustPageCaching) already caches pages when they are
      // fetched, and the provider's CACHE_URLS message can reject uncaught.
      cacheOnNavigation={false}
      // A reload when the device comes online would discard what is on the
      // screen and any page load in progress. Finance syncs on `online` by
      // itself.
      reloadOnOnline={false}
    >
      <ServiceWorkerRegistrar />
      {children}
    </BaseSerwistProvider>
  );
}
