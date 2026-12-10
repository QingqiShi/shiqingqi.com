import { parseDay } from "../ledger/add-days.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

const HOUR_MS = 3_600_000;

const hourFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: MARKET_TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

/** The instant of 09:30 in New York on `date`, when a regular session opens. */
export function marketOpen(date: string): Date {
  const utcNoon = new Date(parseDay(date) + 12 * HOUR_MS);
  const behindUtc = 12 - Number(hourFormat.format(utcNoon));
  return new Date(parseDay(date) + (9.5 + behindUtc) * HOUR_MS);
}
