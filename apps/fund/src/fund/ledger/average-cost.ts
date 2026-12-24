import type { Lot } from "../types.ts";
import type { LedgerSplit } from "./replay-ledger.ts";

interface HeldShares {
  symbol: string;
  quantity: number;
  lots: readonly Pick<Lot, "quantity" | "costPerShare">[];
}

/** What one share of a holding cost on average, in the share units of the book. */
export function averageCost({ lots, quantity }: HeldShares): number {
  return (
    lots.reduce((sum, lot) => sum + lot.quantity * lot.costPerShare, 0) /
    quantity
  );
}

/**
 * The average cost of the fund's shares of `symbol` in the share units of
 * its price today, or null when the fund holds none. The book keeps the
 * units from before a split until the user confirms it, but the price does
 * not wait.
 */
export function averageCostToday(
  {
    positions,
    unconfirmedSplits,
  }: {
    positions: readonly HeldShares[];
    unconfirmedSplits: readonly LedgerSplit[];
  },
  symbol: string,
): number | null {
  const held = positions.find((position) => position.symbol === symbol);
  if (held === undefined || held.quantity === 0) return null;
  return unconfirmedSplits
    .filter((split) => split.symbol === symbol)
    .reduce(
      (cost, { numerator, denominator }) => (cost * denominator) / numerator,
      averageCost(held),
    );
}
