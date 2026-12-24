import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { splitRatio } from "../orders/order-units.ts";
import type { CaseRecord } from "./case-record.ts";
import { changePct } from "./change-pct.ts";

/** How much a stock gains when the manager's judgement is right. */
export interface ExpectedReturn {
  /** How far the upside price is above the purchase price, in percent. */
  pct: number | null;
  /** The date by which the manager expects the upside price. */
  by: string;
  /** The purchase price: the average cost of the fund's shares, or the price at writing of a stock that the fund does not hold. */
  from: "averageCost" | "priceAtWriting";
}

/**
 * The expected return of a case version, or null when it has no scenarios.
 * It does not follow the share price: it changes when the manager changes
 * the upside price, or when the fund's average cost changes.
 */
export function expectedReturn(
  {
    symbol,
    scenarios,
    priceAtWriting,
    priceDate,
  }: Pick<CaseRecord, "symbol" | "scenarios" | "priceAtWriting" | "priceDate">,
  {
    averageCost,
    splits,
    today,
  }: {
    /** What `averageCostToday` gives for the stock. */
    averageCost: number | null;
    /** What `loadPriceSplits` gives for the stock. */
    splits: readonly LedgerSplit[];
    today: string;
  },
): ExpectedReturn | null {
  if (!scenarios) return null;
  const { price, by } = scenarios.upside;
  return averageCost === null
    ? { pct: changePct(priceAtWriting, price), by, from: "priceAtWriting" }
    : {
        pct: changePct(
          averageCost,
          price / splitRatio(splits, symbol, priceDate, today),
        ),
        by,
        from: "averageCost",
      };
}
