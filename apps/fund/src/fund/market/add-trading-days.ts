import { addDays } from "../ledger/add-days.ts";
import { isTradingDay } from "./is-trading-day.ts";

/** The date `count` trading days after `date`, or before it when `count` is negative. */
export function addTradingDays(date: string, count: number): string {
  const step = count < 0 ? -1 : 1;
  let result = date;
  let left = Math.abs(count);
  while (left > 0) {
    result = addDays(result, step);
    if (isTradingDay(result)) left -= 1;
  }
  return result;
}
