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
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import type { Bar, Split } from "../types.ts";
import { exchangeDate } from "./exchange-date.ts";
import { getRawSplits } from "./get-splits.ts";
import { splitFactor } from "./split-factor.ts";
import { unstoredRows, type UnstoredPrices } from "./unstored-rows.ts";

export interface MarketBar extends Bar {
  /** Null for a bar that only a correction adds. */
  source: string | null;
  fetchedAt: Date | null;
  /** The fields a correction changed; `raw` is the value as traded before it. */
  corrections: FieldCorrection[];
}

export type MarketBarsBySymbol = ReadonlyMap<string, readonly MarketBar[]>;

export interface BarRange {
  before: string;
  sessions?: number;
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

/** The last `sessions` of each symbol's list, once sorted by date. */
export function lastSessions<T extends { date: string }>(
  bySymbol: Map<string, T[]>,
  sessions: number | undefined,
): Map<string, T[]> {
  for (const [symbol, rows] of bySymbol) {
    rows.sort((a, b) => a.date.localeCompare(b.date));
    if (sessions !== undefined && rows.length > sessions) {
      bySymbol.set(symbol, rows.slice(-sessions));
    }
  }
  return bySymbol;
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

/**
 * For a seat: the whole bars of each symbol before the date `before`,
 * oldest first, the last `sessions` of them or all from `from`, from what
 * was just fetched from the source and nothing stored (the database keeps
 * only the closes that value the fund). Prices are as traded on each date,
 * with corrections applied. A symbol with no bars maps to an empty list.
 */
export async function sourceBars(
  db: FundDb,
  symbols: readonly string[],
  range: BarRange,
  fetched: UnstoredPrices,
): Promise<MarketBarsBySymbol> {
  const bySymbol = new Map<string, MarketBar[]>(
    symbols.map((symbol) => [symbol, []]),
  );
  if (symbols.length === 0) return bySymbol;
  const rows = await tradedRows(db, symbols, range, fetched);
  const corrections = await loadActiveCorrections(db, "bar", symbols, {
    from: range.from,
    before: range.before,
  });
  const seen = new Set<string>();
  for (const { symbol, source, fetchedAt, ...traded } of rows) {
    const key = rowKey(symbol, traded.date);
    seen.add(key);
    const { bar, corrections: changed } = applyCorrections(
      traded,
      corrections.get(key),
    );
    bySymbol.get(symbol)?.push({
      ...bar,
      source,
      fetchedAt,
      corrections: changed,
    });
  }
  for (const [key, fields] of corrections) {
    const first = fields.values().next().value;
    if (seen.has(key) || first === undefined) continue;
    const added = addedBar(first.date, fields);
    if (!added) continue;
    bySymbol.get(first.symbol)?.push({
      ...added.bar,
      source: null,
      fetchedAt: null,
      corrections: added.corrections,
    });
  }
  return lastSessions(bySymbol, range.sessions);
}
