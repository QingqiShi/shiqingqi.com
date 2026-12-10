import { exchangeDate } from "../fund/market/exchange-date.ts";

const NEW_YORK = "America/New_York";

/** The calendar date, `YYYY-MM-DD`, of `instant` in New York. */
export function newYorkDay(instant: Date): string {
  return exchangeDate(instant, NEW_YORK);
}

/**
 * The rule for a document that changes at most about once a day, such as a
 * company's XBRL facts: it is fetched again when nothing was fetched since
 * the start of the current day in New York. An agent that needs it sooner,
 * such as after a report that came out an hour ago, asks with `refresh`.
 * A document that can change at any moment, such as a company's list of
 * filings, is not under this rule: every read fetches it.
 */
export function fetchDue(lastFetchedAt: Date | null, now: Date): boolean {
  return lastFetchedAt === null || newYorkDay(lastFetchedAt) < newYorkDay(now);
}
