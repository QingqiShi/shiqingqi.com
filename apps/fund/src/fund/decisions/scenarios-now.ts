import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { splitRatio } from "../orders/order-units.ts";
import type { ScenariosRecord } from "./case-record.ts";

/** The scenarios of a case, with what turns their prices into another day's share units. */
export interface WrittenScenarios {
  symbol: string;
  scenarios: ScenariosRecord;
  /** The date whose share units the scenarios are in. */
  priceDate: string;
  splits: readonly LedgerSplit[];
}

/** The scenarios of a case with their prices in the share units of the day `on`. */
export function scenariosNow(
  { symbol, scenarios, priceDate, splits }: WrittenScenarios,
  on: string,
): ScenariosRecord {
  const ratio = splitRatio(splits, symbol, priceDate, on);
  const now = ({ price, by }: ScenariosRecord["base"]) => ({
    price: price / ratio,
    by,
  });
  return {
    downside: now(scenarios.downside),
    base: now(scenarios.base),
    upside: now(scenarios.upside),
  };
}
