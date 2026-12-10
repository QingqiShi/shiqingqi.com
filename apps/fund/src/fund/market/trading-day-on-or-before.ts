import { addTradingDays } from "./add-trading-days.ts";
import { isTradingDay } from "./is-trading-day.ts";

/** `date` when the market had a trading day on it, else the last trading day before it. */
export function tradingDayOnOrBefore(date: string): string {
  return isTradingDay(date) ? date : addTradingDays(date, -1);
}
