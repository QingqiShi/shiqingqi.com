import { usePathname } from "next/navigation";
import { useEffect } from "react";

function didServiceWorkerServe(pathname: string) {
  return performance
    .getEntriesByType("navigation")
    .some(
      (entry) =>
        entry instanceof PerformanceNavigationTiming &&
        entry.workerStart > 0 &&
        new URL(entry.name).pathname === pathname,
    );
}

/**
 * Asks the service worker to fetch and keep the document of a page that it
 * did not serve: a page reached by a link in the app, which fetches only the
 * page's data, or a page that loaded before the service worker was active.
 * Without this, a reload with no network would find no copy of the page.
 *
 * `serviceWorker.controller` cannot tell whether the worker served the page.
 * The worker can take control after the document loaded, and a page that was
 * loading when the worker became active can stay without a controller.
 */
export function useKeepPageOffline() {
  const pathname = usePathname();

  useEffect(() => {
    if (!("serviceWorker" in navigator) || didServiceWorkerServe(pathname)) {
      return;
    }
    void navigator.serviceWorker.ready.then(({ active }) => {
      // Serwist handles this message with the same routes as a fetch.
      active?.postMessage({
        type: "CACHE_URLS",
        payload: { urlsToCache: [pathname] },
      });
    });
  }, [pathname]);
}
