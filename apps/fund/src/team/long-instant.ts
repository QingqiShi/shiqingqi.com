import { exchangeDate } from "#src/fund/market/exchange-date.ts";

const NEW_YORK = "America/New_York";

export function newYorkDate(at: Date): string {
  return exchangeDate(at, NEW_YORK);
}

/** `Wednesday, 25 November 2026`. */
export function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** `08:15`, the time in New York. */
export function newYorkTime(at: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: NEW_YORK,
  }).format(at);
}

/** `Thursday, 10 December 2026, 08:15 New York time`. */
export function longInstant(at: Date): string {
  return `${longDate(newYorkDate(at))}, ${newYorkTime(at)} New York time`;
}
