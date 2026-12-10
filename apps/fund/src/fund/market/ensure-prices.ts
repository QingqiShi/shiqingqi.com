import { mapLimited } from "@tuja/concurrency/map-limited";
import { and, eq, inArray, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dailyBars, instruments, marketCoverage } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { PlatformError } from "../platform-error.ts";
import { addInstruments } from "./add-instruments.ts";
import { dataFailure, type DataFailure } from "./data-failure.ts";
import {
  fetchPrices,
  type FetchStart,
  type PricesAdded,
  type ReplacesToday,
} from "./fetch-prices.ts";
import { lastEndedTradingDay } from "./last-ended-trading-day.ts";
import type { MarketProvider } from "./types.ts";

const CONCURRENCY = 4;
/** Fetched again before the last stored bar, for a dividend or a split the source adds late. */
const OVERLAP_DAYS = 7;

/** Prices to store: every date from `from`, up to the day before `before` or the last ended trading day. */
export interface StoreWant {
  symbol: string;
  from: string;
  before?: string;
}

export interface Coverage {
  fetchedFrom: string;
  fetchedThrough: string;
  fetchedAt: Date;
}

export interface EnsuredPrices {
  added: PricesAdded;
  /** What the source was asked for, of each symbol that was ever fetched. */
  coverage: Map<string, Coverage>;
  failures: DataFailure[];
}

/** What is stored of each symbol: the dates the source was asked for, and the date of its last final close. */
interface StoredState {
  coverage: Map<string, Coverage>;
  lastBars: Map<string, string | undefined>;
}

function merge(wants: readonly StoreWant[]): StoreWant[] {
  const bySymbol = new Map<string, StoreWant>();
  for (const want of wants) {
    const seen = bySymbol.get(want.symbol);
    if (!seen) {
      bySymbol.set(want.symbol, { ...want });
      continue;
    }
    if (want.from < seen.from) seen.from = want.from;
    seen.before =
      seen.before === undefined || want.before === undefined
        ? undefined
        : want.before > seen.before
          ? want.before
          : seen.before;
  }
  return [...bySymbol.values()];
}

export async function loadCoverage(
  db: FundDb,
  symbols: readonly string[],
): Promise<Map<string, Coverage>> {
  if (symbols.length === 0) return new Map();
  const rows = await db
    .select()
    .from(marketCoverage)
    .where(inArray(marketCoverage.symbol, symbols));
  return new Map(
    rows.map(({ symbol, ...coverage }) => [symbol, coverage] as const),
  );
}

async function loadStoredState(
  db: FundDb,
  symbols: readonly string[],
): Promise<StoredState> {
  if (symbols.length === 0) return { coverage: new Map(), lastBars: new Map() };
  const lastBars = new Map(
    (
      await db
        .select({ symbol: dailyBars.symbol, date: max(dailyBars.date) })
        .from(dailyBars)
        .where(
          and(
            inArray(dailyBars.symbol, symbols),
            eq(dailyBars.provisional, false),
          ),
        )
        .groupBy(dailyBars.symbol)
    ).map((row) => [row.symbol, row.date ?? undefined]),
  );
  return { coverage: await loadCoverage(db, symbols), lastBars };
}

/** The last date a want needs: the day before `before`, or the last ended trading day when that is earlier. */
export function wantThrough(before: string | undefined, now: Date): string {
  const ended = lastEndedTradingDay(now);
  if (before === undefined) return ended;
  const dayBefore = addDays(before, -1);
  return dayBefore < ended ? dayBefore : ended;
}

/**
 * Where to fetch so that the stored prices of the symbol cover `from`
 * through `through`, or undefined when they do or `from` has not had a
 * trading day that ended yet: an earlier range back to `from`, or the trading days
 * since the coverage ends, and never a row before `from`. The coverage, not the
 * last bar, decides, so a holiday or a company listed after `from` does not
 * fetch again. Every fetch runs up to now, so the coverage stays one range;
 * a coverage that ends before `from` is replaced, so that the dates between,
 * which nothing reads, are not fetched. `force` fetches the recent trading days
 * even when the coverage is current.
 */
function fetchStart(
  { from, through }: { from: string; through: string },
  state: StoredState,
  symbol: string,
  force = false,
): FetchStart | undefined {
  if (from > through) return undefined;
  const covered = state.coverage.get(symbol);
  if (!covered || from < covered.fetchedFrom) {
    return { from, replacesCoverage: false };
  }
  if (covered.fetchedThrough < from) {
    return { from, replacesCoverage: true };
  }
  if (force || covered.fetchedThrough < through) {
    return {
      from: addDays(
        state.lastBars.get(symbol) ?? covered.fetchedThrough,
        -OVERLAP_DAYS,
      ),
      replacesCoverage: false,
      keepFrom: from,
    };
  }
  return undefined;
}

/**
 * Makes sure that the stored prices of each symbol cover what is wanted,
 * and fetches and stores what they do not (`fetchStart`). Only for prices
 * that the site or the book needs: a read of anything else goes through
 * `pricesForRead`, which stores nothing of it. A symbol with no instrument
 * gets one first (`addInstruments`). A symbol that fails does not stop the
 * others: it is in `failures`. Never call it inside a transaction.
 */
export async function ensurePrices(
  db: FundDb,
  {
    provider,
    now,
    wants,
    force = false,
    replacesToday,
  }: {
    provider: MarketProvider;
    now: Date;
    wants: readonly StoreWant[];
    force?: boolean;
  } & ReplacesToday,
): Promise<EnsuredPrices> {
  const merged = merge(wants);
  const symbols = merged.map((want) => want.symbol);
  const added: PricesAdded = { bars: 0, dividends: 0, splits: 0 };
  if (symbols.length === 0) {
    return { added, coverage: new Map(), failures: [] };
  }
  const known = new Set(
    (
      await db
        .select({ symbol: instruments.symbol })
        .from(instruments)
        .where(inArray(instruments.symbol, symbols))
    ).map((row) => row.symbol),
  );
  const failures: DataFailure[] = [];
  const lookups = await addInstruments(db, provider, {
    symbols: symbols.filter((symbol) => !known.has(symbol)),
  });
  if (lookups.unknown.length > 0) throw unknownSymbols(lookups.unknown);
  failures.push(...lookups.failures);
  const notAdded = new Set(lookups.failures.map((failure) => failure.symbol));
  const state = await loadStoredState(db, symbols);

  await mapLimited(merged, CONCURRENCY, async (want) => {
    if (notAdded.has(want.symbol)) return;
    const start = fetchStart(
      { from: want.from, through: wantThrough(want.before, now) },
      state,
      want.symbol,
      force,
    );
    if (start === undefined) return;
    try {
      const counts = await fetchPrices(db, provider, {
        symbol: want.symbol,
        start,
        now,
        replacesToday,
      });
      added.bars += counts.bars;
      added.dividends += counts.dividends;
      added.splits += counts.splits;
    } catch (error) {
      failures.push(dataFailure(want.symbol, "prices", error));
    }
  });

  failures.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return { added, coverage: await loadCoverage(db, symbols), failures };
}

export function unknownSymbols(unknown: readonly string[]): PlatformError {
  return new PlatformError(
    404,
    "unknown_symbol",
    `The market data source knows no ${unknown.length === 1 ? "symbol" : "symbols"} ${unknown.join(", ")}, so no data of ${unknown.length === 1 ? "it" : "them"} is fetched. Use the Yahoo form of a symbol, such as BRK-B.`,
  );
}
