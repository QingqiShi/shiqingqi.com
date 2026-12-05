import { and, asc, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { FieldCorrection } from "../corrections/correction-fields.ts";
import {
  correctedNumber,
  loadActiveCorrections,
  rowKey,
} from "../corrections/load-active-corrections.ts";
import { dividends } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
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
  /** Null for a dividend that only a correction adds. */
  source: string | null;
  fetchedAt: Date | null;
  corrections: FieldCorrection[];
}

/** The stored amount as paid per share on the ex-date: the source restates it after a split. */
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
 * The dividends of `symbols` with an ex-date from `from` to the day before
 * `before`, oldest first: the stored ones and those of `unstored`, as paid
 * per share on the ex-date, with corrections applied.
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
  const rows = withUnstored(
    await db
      .select()
      .from(dividends)
      .where(and(...conditions))
      .orderBy(asc(dividends.exDate), asc(dividends.symbol)),
    unstoredRows(unstored, symbols, (fetched) => fetched.dividends).filter(
      (row) =>
        row.exDate < before && (from === undefined || row.exDate >= from),
    ),
    (row) => row.exDate,
  );
  const rawSplits = await getRawSplits(db, symbols, {}, unstored);
  const corrections = await loadActiveCorrections(db, "dividend", symbols, {
    from,
    before,
  });
  const stored = new Set<string>();
  const result: MarketDividend[] = rows.map((row) => {
    const key = rowKey(row.symbol, row.exDate);
    stored.add(key);
    const traded = dividendAsTraded(
      row,
      rawSplits.filter((split) => split.symbol === row.symbol),
    );
    const fields = corrections.get(key);
    const correction = fields?.get("amount");
    return {
      symbol: row.symbol,
      exDate: row.exDate,
      amount: correctedNumber(fields, "amount", traded),
      source: row.source,
      fetchedAt: row.fetchedAt,
      corrections: correction ? [{ ...correction, raw: traded }] : [],
    };
  });
  for (const [key, fields] of corrections) {
    const correction = fields.get("amount");
    if (stored.has(key) || typeof correction?.corrected !== "number") continue;
    result.push({
      symbol: correction.symbol,
      exDate: correction.date,
      amount: correction.corrected,
      source: null,
      fetchedAt: null,
      corrections: [correction],
    });
  }
  return result.sort(
    (a, b) =>
      a.exDate.localeCompare(b.exDate) || a.symbol.localeCompare(b.symbol),
  );
}
