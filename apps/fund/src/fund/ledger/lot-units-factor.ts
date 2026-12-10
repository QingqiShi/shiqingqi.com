import type { LedgerSplit } from "./replay-ledger.ts";

export interface UnitsContext {
  /** The date of the price the lot is valued at; a price is in the share units of its date. */
  priceDate: string;
  /** The date of the book. The book has applied the confirmed splits up to this date. */
  asOf: string;
  /** Splits the user confirmed. */
  confirmed: readonly LedgerSplit[];
  /** Splits in the market data on held shares that the user has not confirmed. */
  unconfirmed: readonly LedgerSplit[];
}

/**
 * The factor to multiply the shares of a lot of `symbol` by, so that they
 * are in the share units of the price. The book counts a lot's shares in the
 * units after a split when the user has confirmed the split, or when the lot
 * opened on or after the split's date.
 */
export function lotUnitsFactor(
  symbol: string,
  openedOn: string,
  { priceDate, asOf, confirmed, unconfirmed }: UnitsContext,
): number {
  let factor = 1;
  const apply = (split: LedgerSplit, isConfirmed: boolean) => {
    if (split.symbol !== symbol) return;
    const ratio = split.numerator / split.denominator;
    const sharesNew =
      (isConfirmed && split.date <= asOf) || openedOn >= split.date;
    const priceNew = priceDate >= split.date;
    if (sharesNew && !priceNew) factor /= ratio;
    if (!sharesNew && priceNew) factor *= ratio;
  };
  for (const split of confirmed) apply(split, true);
  for (const split of unconfirmed) apply(split, false);
  return factor;
}
