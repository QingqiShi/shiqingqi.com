"use client";

import { createContext, type ReactNode, use } from "react";
import type { DateLocale } from "./write-date.ts";

const DateLocaleContext = createContext<DateLocale | null>(null);

/**
 * Passes the client the date locale that the server uses for this request, so
 * that the server and the client write each date the same way.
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
