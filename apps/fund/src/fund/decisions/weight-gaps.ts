import type { IdealItem } from "./decisions-schema.ts";

export interface WeightGap {
  symbol: string;
  /** Fractions of the net asset value. */
  currentWeight: number;
  idealWeight: number;
}

/** A weight rounded to the fourth decimal, a hundredth of a percent. */
export function roundWeight(weight: number): number {
  return Math.round(weight * 10_000) / 10_000;
}

/**
 * Every symbol in the ideal portfolio or in the book whose weights in the
 * two differ by at least one share at its latest close, with its weight in
 * each (0 where it is missing), ordered by symbol. A smaller gap is no
 * difference, because no order can close it. A symbol without a price
 * counts as a difference.
 */
export function weightGaps(
  ideal: readonly IdealItem[],
  held: readonly IdealItem[],
  {
    nav,
    priceOf,
  }: { nav: number; priceOf: (symbol: string) => number | undefined },
): WeightGap[] {
  const symbols = new Set([
    ...ideal.map((item) => item.symbol),
    ...held.map((item) => item.symbol),
  ]);
  const weightIn = (items: readonly IdealItem[], symbol: string) =>
    items.find((item) => item.symbol === symbol)?.weight ?? 0;
  return [...symbols]
    .sort()
    .map((symbol) => ({
      symbol,
      currentWeight: weightIn(held, symbol),
      idealWeight: weightIn(ideal, symbol),
    }))
    .filter((gap) => {
      const price = priceOf(gap.symbol);
      return (
        price === undefined ||
        Math.abs(gap.idealWeight - gap.currentWeight) * nav >= price
      );
    })
    .map((gap) => ({
      symbol: gap.symbol,
      currentWeight: roundWeight(gap.currentWeight),
      idealWeight: roundWeight(gap.idealWeight),
    }));
}
