import { roundCents } from "../ledger/round-cents.ts";

/**
 * What holding cash cost against the index, in USD: for each trading day
 * after the first close, the cash at the previous close times the index's
 * return that day. Negative when the index fell while the fund held cash,
 * because the cash then saved money. `closes` are the fund's closes, oldest
 * first; a point on a date that has no index close is skipped.
 */
export function costOfCash(
  closes: readonly { date: string; cash: number }[],
  indexCloses: readonly { date: string; close: number }[],
): number {
  const indexOn = new Map(indexCloses.map((bar) => [bar.date, bar.close]));
  let cost = 0;
  let previous: { cash: number; index: number } | undefined;
  for (const point of closes) {
    const index = indexOn.get(point.date);
    if (index === undefined) continue;
    if (previous !== undefined) {
      cost += previous.cash * (index / previous.index - 1);
    }
    previous = { cash: point.cash, index };
  }
  return roundCents(cost);
}
