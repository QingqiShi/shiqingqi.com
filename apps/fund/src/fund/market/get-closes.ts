import { and, asc, desc, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  closeCorrectionsOf,
  closeKey,
} from "../corrections/close-corrections-of.ts";
import { dailyBars, instruments } from "../fund-schema.ts";
import type { Close } from "../types.ts";
import { lastTradingDays, tradedRows, type BarRange } from "./source-bars.ts";
import {
  NOTHING_UNSTORED,
  withUnstored,
  type UnstoredPrices,
} from "./unstored-rows.ts";

export interface MarketClose extends Close {
  /** Set when `close` is a correction by the user: its id, the cached close that it replaces (`raw`) and its note. */
  correction: { id: string; raw: number; note: string } | null;
}

export type MarketClosesBySymbol = ReadonlyMap<string, readonly MarketClose[]>;

type Row = Close & { symbol: string };

/** The range of `getCloses`. With `provisional`, it also reads today's provisional close, the latest price before the regular session ends, as `writeLiveCloses` stores it. The live valuation does the same. */
export type CloseRange = BarRange & { provisional?: boolean };

async function storedCloses(
  db: FundDb,
  symbols: readonly string[],
  { before, tradingDays, from, provisional = false }: CloseRange,
): Promise<Row[]> {
  const columns = {
    symbol: dailyBars.symbol,
    date: dailyBars.date,
    close: dailyBars.close,
  };
  if (tradingDays === undefined) {
    const conditions: SQL[] = [
      inArray(dailyBars.symbol, symbols),
      lt(dailyBars.date, before),
    ];
    if (from !== undefined) conditions.push(gte(dailyBars.date, from));
    if (!provisional) conditions.push(eq(dailyBars.provisional, false));
    return db
      .select(columns)
      .from(dailyBars)
      .where(and(...conditions))
      .orderBy(asc(dailyBars.symbol), asc(dailyBars.date));
  }
  const conditions: SQL[] = [
    eq(dailyBars.symbol, instruments.symbol),
    lt(dailyBars.date, before),
  ];
  if (from !== undefined) conditions.push(gte(dailyBars.date, from));
  if (!provisional) conditions.push(eq(dailyBars.provisional, false));
  const last = db
    .select(columns)
    .from(dailyBars)
    .where(and(...conditions))
    .orderBy(desc(dailyBars.date))
    .limit(tradingDays)
    .as("recent");
  return db
    .select({ symbol: last.symbol, date: last.date, close: last.close })
    .from(instruments)
    .crossJoinLateral(last)
    .where(inArray(instruments.symbol, symbols))
    .orderBy(asc(last.symbol), asc(last.date));
}

/**
 * For the book and the pages: the closes of each symbol before the date
 * `before`, oldest first. It returns the last `tradingDays` closes, or all
 * of them from `from`. They are the stored closes (already as traded) and
 * the closes in `unstored` for dates with no stored close. Each close is as
 * traded on its date. When the user has corrected a close, the correction
 * replaces it, whatever the cache holds. Only final closes are read, unless
 * `range.provisional` is set. A symbol with no closes maps to an empty list.
 */
export async function getCloses(
  db: FundDb,
  symbols: readonly string[],
  range: CloseRange,
  unstored: UnstoredPrices = NOTHING_UNSTORED,
): Promise<MarketClosesBySymbol> {
  const bySymbol = new Map<string, MarketClose[]>(
    symbols.map((symbol) => [symbol, []]),
  );
  if (symbols.length === 0) return bySymbol;
  // `db` can be a transaction, and a transaction runs one query at a time.
  const stored = await storedCloses(db, symbols, range);
  const fetched: Row[] = (await tradedRows(db, symbols, range, unstored)).map(
    ({ symbol, date, close }) => ({ symbol, date, close }),
  );
  const rows = withUnstored(stored, fetched, (row) => row.date);
  const corrections = await closeCorrectionsOf(db, symbols, range);
  for (const row of rows) {
    const correction = corrections.get(closeKey(row.symbol, row.date));
    bySymbol.get(row.symbol)?.push({
      date: row.date,
      close: correction?.close ?? row.close,
      correction: correction
        ? { id: correction.id, raw: row.close, note: correction.note }
        : null,
    });
  }
  return lastTradingDays(bySymbol, range.tradingDays);
}
