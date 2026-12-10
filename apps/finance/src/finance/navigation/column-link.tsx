"use client";

import { Link } from "@tuja/next-links/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { writeInBrowser } from "./finance-navigator.ts";

/**
 * A link inside a `NavigationSplitView`: it opens a column or goes back to
 * one. It does not scroll to the top, so the page and the other columns stay
 * where they are. When the link only changes the query of the current
 * screen, it updates the browser history without the router, as
 * `FinanceNavigator` does.
 */
export function ColumnLink({
  opens = false,
  ...props
}: ComponentProps<"a"> & {
  href: string;
  /** When true, the link adds an entry that a close goes back from, as `FinanceNavigator.open` does. */
  opens?: boolean;
}) {
  return (
    <Link
      {...props}
      scroll={false}
      onNavigate={(event) => {
        if (writeInBrowser(props.href, opens ? "open" : "push")) {
          event.preventDefault();
        }
      }}
    />
  );
}

/** `FinanceNavigator.replace` for a `NavigationSplitView`, without scrolling. An entry that `open` added stays one that a close goes back from. */
export function useColumnReplace() {
  const router = useRouter();
  return (href: string) => {
    if (!writeInBrowser(href, "replace")) {
      router.replace(href, { scroll: false });
    }
  };
}

/** `FinanceNavigator.open` for a `NavigationSplitView`, without scrolling. */
export function useColumnOpen() {
  const router = useRouter();
  return (href: string) => {
    if (!writeInBrowser(href, "open")) {
      router.push(href, { scroll: false });
    }
  };
}
