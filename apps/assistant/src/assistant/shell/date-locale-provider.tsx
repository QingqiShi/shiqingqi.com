"use client";

import { createContext, type ReactNode, use } from "react";
import type { DateLocale } from "./write-date.ts";

const DateLocaleContext = createContext<DateLocale | null>(null);

/**
 * Gives the client how the server writes dates for this request, so that the
 * server and the client write each date the same.
 */
export function DateLocaleProvider({
  dateLocale,
  children,
}: {
  dateLocale: DateLocale;
  children: ReactNode;
}) {
  return <DateLocaleContext value={dateLocale}>{children}</DateLocaleContext>;
}

/** How this page writes dates and times. */
export function useDateLocale(): DateLocale {
  const dateLocale = use(DateLocaleContext);
  if (!dateLocale) throw new Error("useDateLocale needs a DateLocaleProvider");
  return dateLocale;
}
