import { addDays } from "../ledger/add-days.ts";

/** How many days back a read starts when it gives no `from`. */
const DEFAULT_HISTORY_DAYS = 365;

/** The first date that a read fetches when it gives no `from` and no `tradingDays`. */
export function defaultReadStart(before: string): string {
  return addDays(before, -DEFAULT_HISTORY_DAYS);
}
