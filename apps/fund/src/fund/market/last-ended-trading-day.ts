import { addDays } from "../ledger/add-days.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { addTradingDays } from "./add-trading-days.ts";
import { exchangeDate } from "./exchange-date.ts";
import { marketClosed } from "./market-closed.ts";

/** The last trading day that is over at `now`. */
export function lastEndedTradingDay(now: Date): string {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const latest = marketClosed(today, now) ? today : addDays(today, -1);
  return addTradingDays(addDays(latest, 1), -1);
}
