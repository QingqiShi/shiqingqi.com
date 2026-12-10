import { mapLimited } from "@tuja/concurrency/map-limited";
import { and, eq, inArray, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dailyBars, instruments, marketCoverage } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { ServerError } from "../server-error.ts";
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
/** How many days before the last stored bar a fetch starts, so that it picks up a dividend or a split that the source adds late. */
const OVERLAP_DAYS = 7;

/** Prices to store: every date from `from` up to the day before `before`, or up to the last ended trading day when that is earlier. */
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
  /** For each symbol ever fetched: the dates that the source was asked for. */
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
 * through `through`. Returns undefined when they already do, or when
 * `from` is after `through` (no trading day since `from` has ended yet).
 * - When the coverage is missing or starts after `from`, it fetches from
 *   `from`.
 * - When the coverage ends before `from`, it fetches from `from` and
 *   replaces the coverage, so that the dates between, which nothing reads,
 *   are not fetched.
 * - When the coverage ends before `through`, or `force` is set, it fetches
 *   the recent trading days: it starts 7 days before the last stored bar
 *   (or before the end of the coverage when there is no bar), and keeps no
 *   row before `from`.
 * The coverage decides, not the last bar, so a holiday or a company that
 * was listed after `from` does not cause a new fetch each time. Every
 * fetch runs up to now, so the coverage stays one range.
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
 * Fetches and stores the wanted prices that the stored prices of each
 * symbol do not cover yet (`fetchStart`). Use it only for prices that the
 * site or the book needs: a read of any other prices goes through
 * `pricesForRead`, which stores nothing of them. A symbol with no
 * instrument first gets one (`addInstruments`). When a symbol fails, the
 * others still run, and the failure is listed in `failures`. Never call it
 * inside a transaction.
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

export function unknownSymbols(unknown: readonly string[]): ServerError {
  return new ServerError(
    404,
    "unknown_symbol",
    `The market data source does not know the ${unknown.length === 1 ? "symbol" : "symbols"} ${unknown.join(", ")}, so no data is fetched for ${unknown.length === 1 ? "it" : "them"}. Use the Yahoo form of a symbol, such as BRK-B.`,
  );
}
