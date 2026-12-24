import { and, asc, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dividends } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Dividend, Split } from "../types.ts";
import { exchangeDate } from "./exchange-date.ts";
import { getRawSplits } from "./get-splits.ts";
import { splitFactor } from "./split-factor.ts";
import {
  NOTHING_UNSTORED,
  unstoredRows,
  withUnstored,
  type UnstoredPrices,
} from "./unstored-rows.ts";

export interface MarketDividend extends Dividend {
  source: string;
  fetchedAt: Date;
}

/** The amount per share as paid on the ex-date. The source restates the stored amount after a split, and this undoes that. */
export function dividendAsTraded(
  row: Dividend & { fetchedAt: Date },
  splits: readonly Pick<Split, "date" | "numerator" | "denominator">[],
): number {
  return (
    row.amount *
    splitFactor(
      row.exDate,
      exchangeDate(row.fetchedAt, MARKET_TIME_ZONE),
      splits,
    )
  );
}

/**
 * The dividends of `symbols` with an ex-date from `from` up to the day
 * before `before`, oldest first. They are the stored ones and those in
 * `unstored`, each as paid per share on the ex-date.
 */
export async function getDividends(
  db: FundDb,
  symbols: readonly string[],
  { from, before }: { from?: string; before: string },
  unstored: UnstoredPrices = NOTHING_UNSTORED,
): Promise<MarketDividend[]> {
  if (symbols.length === 0) return [];
  const conditions: SQL[] = [
    inArray(dividends.symbol, symbols),
    lt(dividends.exDate, before),
  ];
  if (from !== undefined) conditions.push(gte(dividends.exDate, from));
  const stored = await db
    .select()
    .from(dividends)
    .where(and(...conditions))
    .orderBy(asc(dividends.exDate), asc(dividends.symbol));
  const rows = withUnstored<MarketDividend>(
    stored.map(({ payDate, ...row }) => ({
      ...row,
      ...(payDate !== null && { payDate }),
    })),
    unstoredRows(unstored, symbols, (fetched) => fetched.dividends).filter(
      (row) =>
        row.exDate < before && (from === undefined || row.exDate >= from),
    ),
    (row) => row.exDate,
  );
  const rawSplits = await getRawSplits(db, symbols, {}, unstored);
  const result: MarketDividend[] = rows.map((row) => ({
    ...row,
    amount: dividendAsTraded(
      row,
      rawSplits.filter((split) => split.symbol === row.symbol),
    ),
  }));
  return result.sort(
    (a, b) =>
      a.exDate.localeCompare(b.exDate) || a.symbol.localeCompare(b.symbol),
  );
}
