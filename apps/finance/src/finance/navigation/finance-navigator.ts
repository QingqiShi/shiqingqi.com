import type { SupportedLocale } from "@tuja/i18n/types";
import { useLocale } from "@tuja/i18n/use-locale";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useRouter } from "next/navigation";
import { financeHref, type FinanceDestination } from "./finance-href.ts";

const OPENED_KEY = "financeOpened";

/**
 * How a navigation changes the history: `push` adds an entry, `open` adds an
 * entry that a close goes back from, and `replace` changes the current entry.
 */
type EntryWrite = "push" | "open" | "replace";

/** Whether `open` added the current history entry, so that a close goes back from it. */
export function isOpenedEntry() {
  const state: unknown = window.history.state;
  return typeof state === "object" && state !== null && OPENED_KEY in state;
}

/**
 * Updates the browser history to `href` without the router, when `href` only
 * changes the query of the current screen. The Finance screens draw from the
 * Replica, so they need no request to the server. Returns false and changes
 * nothing when `href` is another screen, which the router must load.
 * An entry that `open` added keeps its mark through a `replace`. The mark is
 * in `history.state`, so every screen and the shell see it.
 */
export function writeInBrowser(href: string, write: EntryWrite): boolean {
  const url = new URL(href, window.location.href);
  if (
    url.origin !== window.location.origin ||
    url.pathname !== window.location.pathname
  ) {
    return false;
  }
  const opened = write === "replace" ? isOpenedEntry() : write === "open";
  const state = opened ? { [OPENED_KEY]: true } : null;
  if (write === "replace") window.history.replaceState(state, "", url.href);
  else window.history.pushState(state, "", url.href);
  return true;
}

/** Goes to Finance destinations, and decides how each one changes the history. */
interface FinanceNavigator {
  /** Goes to `to` in a new history entry. */
  push: (to: FinanceDestination) => void;
  /** Opens `to` in a new history entry that `close` goes back from, so Back closes it too. */
  open: (to: FinanceDestination) => void;
  /** Changes the current history entry to `to`. An entry that `open` added stays one that `close` goes back from. */
  replace: (to: FinanceDestination) => void;
  /** Goes back when `open` added the current entry; otherwise replaces it with `to`. */
  close: (to: FinanceDestination) => void;
}

type FinanceRouter = Pick<AppRouterInstance, "push" | "replace">;

export function financeNavigator(
  router: FinanceRouter,
  locale: SupportedLocale,
): FinanceNavigator {
  const go = (to: FinanceDestination, write: EntryWrite) => {
    const target = financeHref(to, locale);
    if (writeInBrowser(target, write)) return;
    if (write === "replace") router.replace(target);
    else router.push(target);
  };
  return {
    push: (to) => {
      go(to, "push");
    },
    open: (to) => {
      go(to, "open");
    },
    replace: (to) => {
      go(to, "replace");
    },
    close: (to) => {
      if (isOpenedEntry()) window.history.back();
      else go(to, "replace");
    },
  };
}

/** The Finance navigator, built from the router and the locale of the page. */
export function useFinanceNavigator(): FinanceNavigator {
  return financeNavigator(useRouter(), useLocale());
}
