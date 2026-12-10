import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { exchangeDate } from "./exchange-date.ts";

const CLOSE_HOUR = 16;

const hourFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: MARKET_TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

/** True when the regular session of `day` at the exchange is over at `now`. */
export function marketClosed(day: string, now: Date): boolean {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  if (today !== day) return today > day;
  return Number(hourFormat.format(now)) >= CLOSE_HOUR;
}
