import { exchangeDate } from "../fund/market/exchange-date.ts";

const NEW_YORK = "America/New_York";

/** The calendar date, `YYYY-MM-DD`, of `instant` in New York. */
export function newYorkDay(instant: Date): string {
  return exchangeDate(instant, NEW_YORK);
}

/**
 * The one rule for a document that changes, such as the news of a stock:
 * it is fetched again when nothing was fetched since the start of the
 * current day in New York. A seat that needs it sooner, such as after a
 * report that came out an hour ago, asks with `refresh`.
 */
export function fetchDue(lastFetchedAt: Date | null, now: Date): boolean {
  return lastFetchedAt === null || newYorkDay(lastFetchedAt) < newYorkDay(now);
}
