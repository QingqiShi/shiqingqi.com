import { addDays } from "../ledger/add-days.ts";
import { isSession } from "./is-session.ts";

/** The date `count` sessions after `date`, or before it when `count` is negative. */
export function addSessions(date: string, count: number): string {
  const step = count < 0 ? -1 : 1;
  let result = date;
  let left = Math.abs(count);
  while (left > 0) {
    result = addDays(result, step);
    if (isSession(result)) left -= 1;
  }
  return result;
}
