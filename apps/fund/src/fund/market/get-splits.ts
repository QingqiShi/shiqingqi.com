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

export interface MarketSplit extends Split {
  /** Null for a split that only a correction adds. */
  source: string | null;
  fetchedAt: Date | null;
  corrections: FieldCorrection[];
}

/**
 * The splits as the source gave them, oldest first. The source restated
 * stored prices with these, so a correction never changes them. The book
 * never reads them: it has only the splits the owner confirmed.
 */
export async function getRawSplits(
  db: FundDb,
  symbols: readonly string[],
  { before }: { before?: string } = {},
): Promise<(Split & { fetchedAt: Date })[]> {
  if (symbols.length === 0) return [];
  const conditions: SQL[] = [inArray(splits.symbol, symbols)];
  if (before !== undefined) conditions.push(lt(splits.date, before));
  return db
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
}

/**
 * The splits of `symbols` before `before`, oldest first, with corrections
 * applied. A split that the source lacks shows once a correction gives both
 * its numerator and its denominator.
 */
export async function getSplits(
  db: FundDb,
  symbols: readonly string[],
  { before }: { before?: string } = {},
): Promise<MarketSplit[]> {
  if (symbols.length === 0) return [];
  const conditions: SQL[] = [inArray(splits.symbol, symbols)];
  if (before !== undefined) conditions.push(lt(splits.date, before));
  const rows = await db
    .select()
    .from(splits)
    .where(and(...conditions));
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
