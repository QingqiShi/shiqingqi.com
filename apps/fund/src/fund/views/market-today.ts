import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

/** Today's date in New York, as `YYYY-MM-DD`. The fund counts its days by this date. */
export function marketToday(now = new Date()): string {
  return exchangeDate(now, MARKET_TIME_ZONE);
}
