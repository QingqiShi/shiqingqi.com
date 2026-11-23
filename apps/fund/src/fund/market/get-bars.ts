import { and, asc, desc, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  BAR_FIELDS,
  type BarField,
  type FieldCorrection,
} from "../corrections/correction-fields.ts";
import {
  correctedNumber,
  loadActiveCorrections,
  rowKey,
  type RowCorrections,
} from "../corrections/load-active-corrections.ts";
import { dailyBars, instruments } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import type { Bar, Split } from "../types.ts";
import { exchangeDate } from "./exchange-date.ts";
import { getRawSplits } from "./get-splits.ts";
import { splitFactor } from "./split-factor.ts";

export interface MarketBar extends Bar {
  /** Null for a bar that only a correction adds. */
  source: string | null;
  fetchedAt: Date | null;
  /** The fields a correction changed; `raw` is the value as traded before it. */
  corrections: FieldCorrection[];
}

export type MarketBarsBySymbol = ReadonlyMap<string, readonly MarketBar[]>;

type StoredBar = Bar & { symbol: string; source: string; fetchedAt: Date };

/**
 * The stored row with its prices as traded on its date. `adjClose` stays as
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

function applyCorrections(
  traded: Bar,
  fields: RowCorrections | undefined,
): { bar: Bar; corrections: FieldCorrection[] } {
  const bar = { ...traded };
  const corrections: FieldCorrection[] = [];
  for (const field of BAR_FIELDS) {
    const correction = fields?.get(field);
    if (!correction) continue;
    bar[field] = correctedNumber(fields, field, traded[field]);
    corrections.push({ ...correction, raw: traded[field] });
  }
  return { bar, corrections };
}

/** A bar that the source lacks, from corrections that give at least its close. */
function addedBar(
  date: string,
  fields: RowCorrections,
): { bar: Bar; corrections: FieldCorrection[] } | null {
  const close = fields.get("close")?.corrected;
  if (typeof close !== "number") return null;
  const value = (field: BarField, fallback: number) =>
    correctedNumber(fields, field, fallback);
  return {
    bar: {
      date,
      open: value("open", close),
      high: value("high", close),
      low: value("low", close),
      close,
      adjClose: value("adjClose", close),
      volume: value("volume", 0),
    },
    corrections: [...fields.values()],
  };
}

async function storedBars(
  db: FundDb,
  symbols: readonly string[],
  {
    before,
    sessions,
    from,
  }: { before: string; sessions?: number; from?: string },
): Promise<StoredBar[]> {
  const columns = {
    symbol: dailyBars.symbol,
    date: dailyBars.date,
    open: dailyBars.open,
    high: dailyBars.high,
    low: dailyBars.low,
    close: dailyBars.close,
    adjClose: dailyBars.adjClose,
    volume: dailyBars.volume,
    source: dailyBars.source,
    fetchedAt: dailyBars.fetchedAt,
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
    .select({
      symbol: last.symbol,
      date: last.date,
      open: last.open,
      high: last.high,
      low: last.low,
      close: last.close,
      adjClose: last.adjClose,
      volume: last.volume,
      source: last.source,
      fetchedAt: last.fetchedAt,
    })
    .from(instruments)
    .crossJoinLateral(last)
    .where(inArray(instruments.symbol, symbols))
    .orderBy(asc(last.symbol), asc(last.date));
}

/**
 * The bars of each symbol before the date `before`, oldest first: the last
 * `sessions` of them, or all from `from`. Prices are as traded on each date,
 * with corrections applied. A symbol with no bars maps to an empty list.
 */
export async function getBars(
  db: FundDb,
  symbols: readonly string[],
  range: { before: string; sessions?: number; from?: string },
): Promise<MarketBarsBySymbol> {
  const bySymbol = new Map<string, MarketBar[]>(
    symbols.map((symbol) => [symbol, []]),
  );
  if (symbols.length === 0) return bySymbol;
  // A transaction runs one query at a time, and `db` can be one.
  const rows = await storedBars(db, symbols, range);
  const rawSplits = await getRawSplits(db, symbols);
  const corrections = await loadActiveCorrections(db, "bar", symbols, {
    from: range.from,
    before: range.before,
  });
  const splitsOf = (symbol: string) =>
    rawSplits.filter((split) => split.symbol === symbol);
  const stored = new Set<string>();
  for (const row of rows) {
    const key = rowKey(row.symbol, row.date);
    stored.add(key);
    const { bar, corrections: changed } = applyCorrections(
      asTraded(row, splitsOf(row.symbol)),
      corrections.get(key),
    );
    bySymbol.get(row.symbol)?.push({
      ...bar,
      source: row.source,
      fetchedAt: row.fetchedAt,
      corrections: changed,
    });
  }
  for (const [key, fields] of corrections) {
    const first = fields.values().next().value;
    if (stored.has(key) || first === undefined) continue;
    const added = addedBar(first.date, fields);
    if (!added) continue;
    bySymbol.get(first.symbol)?.push({
      ...added.bar,
      source: null,
      fetchedAt: null,
      corrections: added.corrections,
    });
  }
  for (const [symbol, bars] of bySymbol) {
    bars.sort((a, b) => a.date.localeCompare(b.date));
    if (range.sessions !== undefined && bars.length > range.sessions) {
      bySymbol.set(symbol, bars.slice(-range.sessions));
    }
  }
  return bySymbol;
}
