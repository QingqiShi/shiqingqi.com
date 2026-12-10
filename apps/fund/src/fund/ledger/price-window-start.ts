import { addDays } from "./add-days.ts";

/** Enough days to cover a weekend and a run of holidays. */
const LOOKBACK_DAYS = 10;

/**
 * The first date of the bars to load for a fund that started on `startedOn`.
 * It is earlier than the start, because the last close known on the first
 * day is from an earlier trading day.
 */
export function priceWindowStart(startedOn: string): string {
  return addDays(startedOn, -LOOKBACK_DAYS);
}
