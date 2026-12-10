import { addDays } from "./add-days.ts";

/** A weekend and a run of holidays fit in this many days. */
const LOOKBACK_DAYS = 10;

/**
 * The first date of the bars to load for a fund that started on `startedOn`.
 * It is before the start, because on the first day the last close is an
 * earlier trading day's.
 */
export function priceWindowStart(startedOn: string): string {
  return addDays(startedOn, -LOOKBACK_DAYS);
}
