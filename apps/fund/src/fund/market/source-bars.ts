import type { FundDb } from "#src/db/types.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Bar, Split } from "../types.ts";
import { exchangeDate } from "./exchange-date.ts";
import { getRawSplits } from "./get-splits.ts";
import { splitFactor } from "./split-factor.ts";
import { unstoredRows, type UnstoredPrices } from "./unstored-rows.ts";

export type BarsBySymbol = ReadonlyMap<string, readonly Bar[]>;

export interface BarRange {
  before: string;
  tradingDays?: number;
  from?: string;
}

/**
 * A fetched row with its prices as traded on its date. `adjClose` stays as
 * the source gave it: it is a series adjusted for splits and dividends.
 */
export function asTraded(
  row: Bar & { fetchedAt: Date },
  splits: readonly Pick<Split, "date" | "numerator" | "denominator">[],
): Bar {
  const factor = splitFactor(
    row.date,
    exchangeDate(row.fetchedAt, MARKET_TIME_ZONE),
    splits,
  );
  return {
    date: row.date,
    open: row.open * factor,
    high: row.high * factor,
    low: row.low * factor,
    close: row.close * factor,
    adjClose: row.adjClose,
    volume: Math.round(row.volume / factor),
  };
}

/** The rows of `fetched` in `range`, with their prices as traded on each date. */
export async function tradedRows(
  db: FundDb,
  symbols: readonly string[],
  range: BarRange,
  fetched: UnstoredPrices,
): Promise<(Bar & { symbol: string; source: string; fetchedAt: Date })[]> {
  const rawSplits = await getRawSplits(db, symbols, {}, fetched);
  return unstoredRows(fetched, symbols, (prices) => prices.bars)
    .filter(
      (row) =>
        row.date < range.before &&
        (range.from === undefined || row.date >= range.from),
    )
    .map((row) => ({
      ...row,
      ...asTraded(
        row,
        rawSplits.filter((split) => split.symbol === row.symbol),
      ),
    }));
}

/** Sorts each symbol's list by date and, when `tradingDays` is given, keeps only the last `tradingDays` entries. */
export function lastTradingDays<T extends { date: string }>(
  bySymbol: Map<string, T[]>,
  tradingDays: number | undefined,
): Map<string, T[]> {
  for (const [symbol, rows] of bySymbol) {
    rows.sort((a, b) => a.date.localeCompare(b.date));
    if (tradingDays !== undefined && rows.length > tradingDays) {
      bySymbol.set(symbol, rows.slice(-tradingDays));
    }
  }
  return bySymbol;
}

/**
 * A price of the source rounded to 4 decimals, because the source gives
 * single-precision floats, such as 92.0199966430664 for 92.02.
 */
function quoted(price: number): number {
  return Math.round(price * 10_000) / 10_000;
}

/**
 * For an agent: the full bars (open, high, low, close, adjusted close and
 * volume) of each symbol before the date `before`, oldest first. It returns
 * the last `tradingDays` bars, or all of them from `from`. The bars come
 * from what was just fetched from the source, and none are read from the
 * database, which keeps only the closes that value the fund. Prices are as
 * traded on each date, to 4 decimals. A symbol with no bars maps to an
 * empty list.
 */
export async function sourceBars(
  db: FundDb,
  symbols: readonly string[],
  range: BarRange,
  fetched: UnstoredPrices,
): Promise<BarsBySymbol> {
  const bySymbol = new Map<string, Bar[]>(
    symbols.map((symbol) => [symbol, []]),
  );
  if (symbols.length === 0) return bySymbol;
  for (const row of await tradedRows(db, symbols, range, fetched)) {
    bySymbol.get(row.symbol)?.push({
      date: row.date,
      open: quoted(row.open),
      high: quoted(row.high),
      low: quoted(row.low),
      close: quoted(row.close),
      adjClose: quoted(row.adjClose),
      volume: row.volume,
    });
  }
  return lastTradingDays(bySymbol, range.tradingDays);
}
