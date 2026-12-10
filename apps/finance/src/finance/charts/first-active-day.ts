import type { BalanceSeries } from "../domain/balance/compute-daily-balances.ts";

/**
 * The first epoch day on which the series has a balance other than zero, or
 * null. A zero opening valuation from years before any money moved does not
 * stretch the "All" range.
 */
export function firstActiveDay(series: BalanceSeries): number | null {
  for (let index = 0; index < series.days.length; index++) {
    if (series.balances[index] !== 0) return series.days[index];
  }
  return null;
}
