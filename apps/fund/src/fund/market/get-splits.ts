import { and, asc, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { FieldCorrection } from "../corrections/correction-fields.ts";
import {
  correctedNumber,
  loadActiveCorrections,
  rowKey,
} from "../corrections/load-active-corrections.ts";
import { splits } from "../fund-schema.ts";
import type { Split } from "../types.ts";
import {
  NOTHING_UNSTORED,
  unstoredRows,
  withUnstored,
  type UnstoredPrices,
} from "./unstored-rows.ts";

export interface MarketSplit extends Split {
  /** Null for a split that only a correction adds. */
  source: string | null;
  fetchedAt: Date | null;
  corrections: FieldCorrection[];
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
 * those of `unstored`. The source restated stored prices with these, so a
 * correction never changes them. The book never reads them: it has only
 * the splits the owner confirmed.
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

/**
 * The splits of `symbols` before `before`, oldest first, with corrections
 * applied: the stored ones and those of `unstored`. A split that the source lacks shows once a correction gives both
 * its numerator and its denominator.
 */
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
  const corrections = await loadActiveCorrections(db, "split", symbols, {
    before,
  });
  const result: MarketSplit[] = rows.map((row) => {
    const fields = corrections.get(rowKey(row.symbol, row.date));
    return {
      symbol: row.symbol,
      date: row.date,
      numerator: correctedNumber(fields, "numerator", row.numerator),
      denominator: correctedNumber(fields, "denominator", row.denominator),
      source: row.source,
      fetchedAt: row.fetchedAt,
      corrections: [...(fields?.values() ?? [])].map((correction) => ({
        ...correction,
        raw: correction.field === "numerator" ? row.numerator : row.denominator,
      })),
    };
  });
  const stored = new Set(rows.map((row) => rowKey(row.symbol, row.date)));
  for (const [key, fields] of corrections) {
    const numerator = fields.get("numerator");
    const denominator = fields.get("denominator");
    if (
      stored.has(key) ||
      typeof numerator?.corrected !== "number" ||
      typeof denominator?.corrected !== "number"
    ) {
      continue;
    }
    result.push({
      symbol: numerator.symbol,
      date: numerator.date,
      numerator: numerator.corrected,
      denominator: denominator.corrected,
      source: null,
      fetchedAt: null,
      corrections: [numerator, denominator],
    });
  }
  return result.sort(
    (a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol),
  );
}
