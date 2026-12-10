import { useLayoutEffect, useRef } from "react";
import { isPlainClick } from "../../actions/is-plain-click.ts";
import { normalizeUrl } from "../normalize-url.ts";
import type { SplitViewState } from "./split-view-link.tsx";
import type {
  NavigationSplitViewColumn,
  NavigationSplitViewDetail,
} from "./types.ts";

/**
 * The URL of the history entry before this one. It comes from the browser
 * when the browser reports it, and otherwise from the push that a column link
 * of the view made to reach this entry.
 */
function previousEntryUrl(pushed: { from: string; to: string } | null) {
  if ("navigation" in window && window.navigation.currentEntry !== null) {
    const index = window.navigation.currentEntry.index;
    const url = index > 0 ? window.navigation.entries()[index - 1]?.url : null;
    return url == null ? null : normalizeUrl(url);
  }
  return pushed !== null && pushed.to === normalizeUrl(window.location.href)
    ? pushed.from
    : null;
}

/** @internal */
export function useColumnHistory({
  content,
  detail,
  deepestKey,
  deepestBackHref,
  isRouted,
  capture,
  replace,
  replaceWaiting,
}: {
  content: NavigationSplitViewColumn;
  detail: NavigationSplitViewDetail | null | undefined;
  deepestKey: string | null | undefined;
  deepestBackHref: string | undefined;
  isRouted: boolean;
  capture: (to: string, isHistoryStep?: boolean) => void;
  replace: (href: string) => void;
  replaceWaiting: (href: string) => void;
}) {
  const leavingRef = useRef<string | null>(null);
  const pushedRef = useRef<{ from: string; to: string } | null>(null);
  const pressedRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    leavingRef.current = null;
  }, [deepestKey, deepestBackHref]);

  const takeOff = (href: string) => {
    // While a destination that the user opened from the list is still loading,
    // the content shows a back link to the list's URL, which is still the
    // current URL. Replacing the current URL with itself starts a navigation
    // that takes the place of the pending one.
    if (normalizeUrl(href) === normalizeUrl(window.location.href)) {
      replace(href);
      return;
    }
    if (leavingRef.current === window.location.href) return;
    leavingRef.current = window.location.href;
    capture(href);
    if (previousEntryUrl(pushedRef.current) === normalizeUrl(href)) {
      window.history.back();
    } else {
      replaceWaiting(href);
    }
  };

  const follow: SplitViewState["follow"] = (event, href, column) => {
    if (event.defaultPrevented || !isPlainClick(event)) return;
    pressedRef.current = event.currentTarget;
    const target = normalizeUrl(href);
    if (target === normalizeUrl(window.location.href)) {
      // A link to the page that already shows makes the router load it again.
      if (!isRouted) event.preventDefault();
      return;
    }
    const backs = [content.back, detail?.back];
    if (
      backs.some((back) => back != null && normalizeUrl(back.href) === target)
    ) {
      event.preventDefault();
      takeOff(href);
      return;
    }
    const changesShownColumn =
      column === "sidebar"
        ? content.back != null
        : column === "content" && detail != null;
    capture(href);
    if (changesShownColumn) {
      event.preventDefault();
      replaceWaiting(href);
      return;
    }
    pushedRef.current = {
      from: normalizeUrl(window.location.href),
      to: target,
    };
  };

  return { takeOff, follow, pressedRef };
}
