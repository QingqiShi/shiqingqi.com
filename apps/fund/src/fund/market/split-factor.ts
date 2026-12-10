import type { Split } from "../types.ts";

/**
 * The factor that turns a stored price into the price as traded on `date`.
 * The source restates past prices after each split, so a price fetched on
 * `fetchedOn` has been divided by every split after `date` up to
 * `fetchedOn`.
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
