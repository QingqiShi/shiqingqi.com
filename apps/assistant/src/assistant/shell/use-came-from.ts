import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

let shownPath: string | null = null;
let pathBefore: string | null = null;

function pathnameOf(path: string) {
  return new URL(path, "http://localhost").pathname;
}

/**
 * Records the page that showed before this one, with its query, for
 * `useCameFrom`; Home's views differ only by their query. The frame of every
 * page renders it once, inside a Suspense boundary, because reading search
 * params needs one.
 */
export function RecordShownPath() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    const path = window.location.pathname + window.location.search;
    if (path === shownPath) return;
    pathBefore = shownPath;
    shownPath = path;
  }, [pathname, search]);
  return null;
}

/**
 * The path and query of the page in the app that the user opened this page
 * from. It is fixed when the page first renders. Null after a load from
 * outside the app, such as a link in a notification or a launch from the home
 * screen.
 */
export function useCameFrom(): string | null {
  const pathname = usePathname();
  const [cameFrom] = useState(() => {
    // The frame records a page after its first render. During the first render
    // of a new page, `shownPath` can therefore still be the previous page.
    if (shownPath === null) return null;
    return pathnameOf(shownPath) === pathname ? pathBefore : shownPath;
  });
  return cameFrom;
}
