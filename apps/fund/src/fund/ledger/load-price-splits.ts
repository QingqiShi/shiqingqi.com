import type { FundDb } from "#src/db/types.ts";
import { getSplits } from "../market/get-splits.ts";
import { loadConfirmedSplits } from "./load-confirmed-splits.ts";
import type { LedgerSplit } from "./replay-ledger.ts";

/** The splits of both lists, one for each stock and date: where both have one, that of `inData`, which the prices follow. */
export function mergedSplits(
  recorded: readonly LedgerSplit[],
  inData: readonly LedgerSplit[],
): LedgerSplit[] {
  const byStockAndDate = new Map(
    [...recorded, ...inData].map(({ symbol, date, numerator, denominator }) => [
      `${symbol} ${date}`,
      { symbol, date, numerator, denominator },
    ]),
  );
  return [...byStockAndDate.values()];
}

/**
 * The splits of `symbols` that their prices show: those of the price data,
 * and those that the user recorded and the price data does not have. Use
 * them to compare prices of different days. A transaction can call it.
 */
export async function loadPriceSplits(
  db: FundDb,
  symbols: readonly string[],
): Promise<LedgerSplit[]> {
  const inData = await getSplits(db, symbols);
  const recorded = await loadConfirmedSplits(db);
  return mergedSplits(
    recorded.filter(({ symbol }) => symbols.includes(symbol)),
    inData,
  );
}
