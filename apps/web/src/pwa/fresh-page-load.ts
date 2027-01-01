import { PAGE_LOAD_HEADER } from "@tuja/i18n/constants";
import type { SerwistPlugin } from "serwist";

/**
 * Asks the site for the current page on every page load. When Safari reopens a
 * tab, it takes the page from its own HTTP cache, however old, also when the
 * worker passes on the request of the page load. `request.cache` does not tell
 * such a load apart.
 */
export const freshPageLoad: SerwistPlugin = {
  requestWillFetch: ({ request }) => {
    const headers = new Headers(request.headers);
    headers.set(PAGE_LOAD_HEADER, "1");
    return Promise.resolve(
      new Request(request, { cache: "no-cache", headers }),
    );
  },
  // Without a network and a stored page, the copy of the browser is the last
  // one left.
  handlerDidError: ({ request }) => fetch(request).catch(() => undefined),
};
