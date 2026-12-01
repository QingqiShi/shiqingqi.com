import { addDays } from "../ledger/add-days.ts";
import { addSessions } from "./add-sessions.ts";

/** A US exchange closes on about 10 of its 261 weekdays a year; this is more. */
const HOLIDAY_SHARE = 0.05;
/** A run of holidays near the start, such as Christmas and New Year, fits in this many days. */
const HOLIDAY_RUN_DAYS = 7;

/** A first date from which `sessions` sessions before `before` are sure to be found, holidays included. */
export function sessionsStart(before: string, sessions: number): string {
  const padded = sessions + Math.ceil(sessions * HOLIDAY_SHARE);
  return addDays(addSessions(before, -padded), -HOLIDAY_RUN_DAYS);
}
