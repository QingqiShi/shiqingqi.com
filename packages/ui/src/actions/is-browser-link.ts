import type { LinkSlotProps } from "./link-provider.tsx";

/**
 * Whether the browser must follow the link itself: the link leaves the app,
 * goes to a route handler, stays on the page at a fragment, opens elsewhere,
 * or downloads a file. The router fetches a page before it navigates, and a
 * route handler such as an OAuth entry must not run from that fetch.
 */
export function isBrowserLink({
  href,
  target,
  download,
}: Pick<LinkSlotProps, "href" | "target" | "download">) {
  return (
    /^([a-z][a-z\d+.-]*:|\/\/|#|\/api(\/|\?|$))/i.test(href) ||
    (target !== undefined && target !== "_self") ||
    download !== undefined
  );
}
