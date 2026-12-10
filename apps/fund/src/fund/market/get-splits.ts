import { and, asc, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { splits } from "../fund-schema.ts";
import type { Split } from "../types.ts";
import {
  NOTHING_UNSTORED,
  unstoredRows,
  withUnstored,
  type UnstoredPrices,
} from "./unstored-rows.ts";

export interface MarketSplit extends Split {
  source: string;
  fetchedAt: Date;
}

function oldestFirst<T extends { symbol: string; date: string }>(
  rows: T[],
): T[] {
  return rows.sort(
    (a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol),
  );
}

function unstoredSplits(
  unstored: UnstoredPrices,
  symbols: readonly string[],
  before: string | undefined,
) {
  return unstoredRows(unstored, symbols, (fetched) => fetched.splits).filter(
    (split) => before === undefined || split.date < before,
  );
}

/**
 * The splits as the source gave them, oldest first: the stored ones and
 * those in `unstored`. The source restated its prices with these splits.
 * The book never reads them: it uses only the splits that the user
 * confirmed.
 */
export async function getRawSplits(
  db: FundDb,
  symbols: readonly string[],
  { before }: { before?: string } = {},
  unstored: UnstoredPrices = NOTHING_UNSTORED,
): Promise<(Split & { fetchedAt: Date })[]> {
  if (symbols.length === 0) return [];
  const conditions: SQL[] = [inArray(splits.symbol, symbols)];
  if (before !== undefined) conditions.push(lt(splits.date, before));
  const stored = await db
    .select({
      symbol: splits.symbol,
      date: splits.date,
      numerator: splits.numerator,
      denominator: splits.denominator,
      fetchedAt: splits.fetchedAt,
    })
    .from(splits)
    .where(and(...conditions))
    .orderBy(asc(splits.date), asc(splits.symbol));
  return oldestFirst(
    withUnstored(
      stored,
      unstoredSplits(unstored, symbols, before).map(
        ({ symbol, date, numerator, denominator, fetchedAt }) => ({
          symbol,
          date,
          numerator,
          denominator,
          fetchedAt,
        }),
      ),
      (row) => row.date,
    ),
  );
}

/** The splits of `symbols` before `before`, oldest first: the stored ones and those in `unstored`. */
export async function getSplits(
  db: FundDb,
  symbols: readonly string[],
  { before }: { before?: string } = {},
  unstored: UnstoredPrices = NOTHING_UNSTORED,
): Promise<MarketSplit[]> {
  if (symbols.length === 0) return [];
  const conditions: SQL[] = [inArray(splits.symbol, symbols)];
  if (before !== undefined) conditions.push(lt(splits.date, before));
  const rows = withUnstored(
    await db
      .select()
      .from(splits)
      .where(and(...conditions)),
    unstoredSplits(unstored, symbols, before),
    (row) => row.date,
  );
  return oldestFirst(
    rows.map((row) => ({
      symbol: row.symbol,
      date: row.date,
      numerator: row.numerator,
      denominator: row.denominator,
      source: row.source,
      fetchedAt: row.fetchedAt,
    })),
  );
}
