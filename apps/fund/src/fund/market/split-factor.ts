import type { Split } from "../types.ts";

/**
 * What to multiply a stored price by to get the price as traded on `date`.
 * The source restates past prices after each split, so a row fetched on
 * `fetchedOn` is divided by every split after `date` up to `fetchedOn`.
 */
export function splitFactor(
  date: string,
  fetchedOn: string,
  splits: readonly Pick<Split, "date" | "numerator" | "denominator">[],
): number {
  let factor = 1;
  for (const split of splits) {
    if (split.date > date && split.date <= fetchedOn) {
      factor *= split.numerator / split.denominator;
    }
  }
  return factor;
}
