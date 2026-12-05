import { and, asc, desc, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { FieldCorrection } from "../corrections/correction-fields.ts";
import {
  correctedNumber,
  loadActiveCorrections,
  rowKey,
} from "../corrections/load-active-corrections.ts";
import { dailyBars, instruments } from "../fund-schema.ts";
import type { Close } from "../types.ts";
import { lastSessions, tradedRows, type BarRange } from "./source-bars.ts";
import {
  NOTHING_UNSTORED,
  withUnstored,
  type UnstoredPrices,
} from "./unstored-rows.ts";

export interface MarketClose extends Close {
  /** False for a close that only a correction gives. */
  fromSource: boolean;
  /** The correction of the close, if any; `raw` is the close as traded before it. */
  corrections: FieldCorrection[];
}

export type MarketClosesBySymbol = ReadonlyMap<string, readonly MarketClose[]>;

type Row = Close & { symbol: string };

async function storedCloses(
  db: FundDb,
  symbols: readonly string[],
  { before, sessions, from }: BarRange,
): Promise<Row[]> {
  const columns = {
    symbol: dailyBars.symbol,
    date: dailyBars.date,
    close: dailyBars.close,
  };
  if (sessions === undefined) {
    const conditions: SQL[] = [
      inArray(dailyBars.symbol, symbols),
      lt(dailyBars.date, before),
    ];
    if (from !== undefined) conditions.push(gte(dailyBars.date, from));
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
  const last = db
    .select(columns)
    .from(dailyBars)
    .where(and(...conditions))
    .orderBy(desc(dailyBars.date))
    .limit(sessions)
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
 * `before`, oldest first, the last `sessions` of them or all from `from`;
 * the stored ones (already as traded), and those of `unstored` of a date
 * with no stored close. Each is as traded on its date, with its correction
 * applied. A symbol with no closes maps to an empty list.
 */
export async function getCloses(
  db: FundDb,
  symbols: readonly string[],
  range: BarRange,
  unstored: UnstoredPrices = NOTHING_UNSTORED,
): Promise<MarketClosesBySymbol> {
  const bySymbol = new Map<string, MarketClose[]>(
    symbols.map((symbol) => [symbol, []]),
  );
  if (symbols.length === 0) return bySymbol;
  // A transaction runs one query at a time, and `db` can be one.
  const stored = await storedCloses(db, symbols, range);
  const fetched: Row[] = (await tradedRows(db, symbols, range, unstored)).map(
    ({ symbol, date, close }) => ({ symbol, date, close }),
  );
  const rows = withUnstored(stored, fetched, (row) => row.date);
  const corrections = await loadActiveCorrections(db, "bar", symbols, {
    from: range.from,
    before: range.before,
  });
  const seen = new Set<string>();
  for (const row of rows) {
    const key = rowKey(row.symbol, row.date);
    seen.add(key);
    const fields = corrections.get(key);
    const correction = fields?.get("close");
    bySymbol.get(row.symbol)?.push({
      date: row.date,
      close: correctedNumber(fields, "close", row.close),
      fromSource: true,
      corrections: correction ? [{ ...correction, raw: row.close }] : [],
    });
  }
  for (const [key, fields] of corrections) {
    const correction = fields.get("close");
    if (seen.has(key) || correction === undefined) continue;
    if (typeof correction.corrected !== "number") continue;
    bySymbol.get(correction.symbol)?.push({
      date: correction.date,
      close: correction.corrected,
      fromSource: false,
      corrections: [correction],
    });
  }
  return lastSessions(bySymbol, range.sessions);
}
