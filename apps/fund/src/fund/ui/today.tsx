"use client";

import { useLocale } from "@tuja/i18n/use-locale";
import { createContext, use, type ReactNode } from "react";
import { displayDateInYear } from "./display-date.ts";

const TodayContext = createContext<string | null>(null);

/** Gives the components below it today's date in New York, `YYYY-MM-DD`, from the server. */
export function Today({
  date,
  children,
}: {
  date: string;
  children: ReactNode;
}) {
  return <TodayContext value={date}>{children}</TodayContext>;
}

/** Writes a calendar date as `displayDateInYear` does: with its year only when that is not the year of the nearest `Today`. */
export function useDisplayDate(): (
  date: string,
  style?: "day" | "weekday",
) => string {
  const locale = useLocale();
  const today = use(TodayContext);
  if (today === null) throw new Error("useDisplayDate needs a Today above it");
  return (date, style) => displayDateInYear(date, locale, today, style);
}
