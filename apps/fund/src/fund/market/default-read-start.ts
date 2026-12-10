import { addDays } from "../ledger/add-days.ts";

/** How far back a read with no range goes when nothing of the symbol is stored yet. */
const DEFAULT_HISTORY_DAYS = 365;

/** The first date that a read with no `from` and no `tradingDays` fetches, for a symbol never fetched. */
export function defaultReadStart(before: string): string {
  return addDays(before, -DEFAULT_HISTORY_DAYS);
}
