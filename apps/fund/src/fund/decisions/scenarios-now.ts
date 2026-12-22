import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { splitRatio } from "../orders/order-units.ts";
import { annualisedReturnPct } from "./annualised-return-pct.ts";
import type { ScenariosRecord } from "./case-record.ts";

/** The scenarios of a case, with what turns their prices into another day's share units. */
export interface WrittenScenarios {
  symbol: string;
  scenarios: ScenariosRecord;
  /** The date whose share units the scenarios are in. */
  priceDate: string;
  splits: readonly LedgerSplit[];
}

/**
 * The scenarios of a case against a price of the stock: each target in the
 * share units of the day of `price`, and the yearly return that it means
 * from that price on the date `today`.
 */
export function scenariosNow(
  { symbol, scenarios, priceDate, splits }: WrittenScenarios,
  price: { price: number; date: string },
  today: string,
): ScenariosRecord {
  const ratio = splitRatio(splits, symbol, priceDate, price.date);
  const now = ({ price: written, by }: ScenariosRecord["base"]) => {
    const target = written / ratio;
    return {
      price: target,
      by,
      annualisedReturnPct: annualisedReturnPct(price.price, target, today, by),
    };
  };
  return {
    downside: now(scenarios.downside),
    base: now(scenarios.base),
    upside: now(scenarios.upside),
  };
}
