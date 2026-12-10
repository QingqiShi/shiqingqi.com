import { addDays } from "../ledger/add-days.ts";
import { addTradingDays } from "./add-trading-days.ts";

/** A US exchange is closed on about 10 of its 261 weekdays a year; this share is higher. */
const HOLIDAY_SHARE = 0.05;
/** A run of holidays at the start, such as Christmas and New Year, fits within this many days. */
const HOLIDAY_RUN_DAYS = 7;

/** A date early enough that all of the `tradingDays` trading days before `before` fall on or after it, even with holidays in between. */
export function tradingDaysStart(before: string, tradingDays: number): string {
  const padded = tradingDays + Math.ceil(tradingDays * HOLIDAY_SHARE);
  return addDays(addTradingDays(before, -padded), -HOLIDAY_RUN_DAYS);
}
