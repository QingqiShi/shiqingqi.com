import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

/** Today's date in New York, `YYYY-MM-DD`: the date the fund's day turns on. */
export function marketToday(now = new Date()): string {
  return exchangeDate(now, MARKET_TIME_ZONE);
}
