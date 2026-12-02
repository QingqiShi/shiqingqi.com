import { inArray, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dailyBars, instruments, marketCoverage } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { PlatformError } from "../platform-error.ts";
import { addInstruments } from "./add-instruments.ts";
import { dataFailure, type DataFailure } from "./data-failure.ts";
import { defaultReadStart } from "./default-read-start.ts";
import { fetchPrices, type PricesAdded } from "./fetch-prices.ts";
import { lastEndedSession } from "./last-ended-session.ts";
import { mapLimited } from "./map-limited.ts";
import type { MarketProvider } from "./types.ts";

const CONCURRENCY = 4;
/** Fetched again before the last stored bar, for a dividend or a split the source adds late. */
const OVERLAP_DAYS = 7;

/**
 * The prices a reader needs: every date from `from`, up to the day before
 * `before` or the last ended session. With no `from`, what is covered, or a
 * year for a symbol never fetched.
 */
export interface PriceWant {
  symbol: string;
  from?: string;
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

function merge(wants: readonly PriceWant[]): PriceWant[] {
  const bySymbol = new Map<string, PriceWant>();
  for (const want of wants) {
    const seen = bySymbol.get(want.symbol);
    if (!seen) {
      bySymbol.set(want.symbol, { ...want });
      continue;
    }
    if (
      want.from !== undefined &&
      (seen.from === undefined || want.from < seen.from)
    ) {
      seen.from = want.from;
    }
    seen.before =
      seen.before === undefined || want.before === undefined
        ? undefined
        : want.before > seen.before
          ? want.before
          : seen.before;
  }
  return [...bySymbol.values()];
}

async function loadCoverage(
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

/**
 * Makes sure that the stored prices of each symbol cover what the reader
 * wants, and fetches what they do not: an earlier range back to `from`, or
 * the sessions since the coverage ends. The coverage, not the last bar,
 * decides, so a holiday or a company listed after `from` does not fetch
 * again. `force` fetches the recent sessions even when the coverage is
 * current. A symbol with no instrument gets one first (`addInstruments`).
 * A symbol that fails does not stop the others: it is in `failures`.
 * Never call it inside a transaction.
 */
export async function ensurePrices(
  db: FundDb,
  {
    provider,
    now,
    wants,
    force = false,
  }: {
    provider: MarketProvider;
    now: Date;
    wants: readonly PriceWant[];
    force?: boolean;
  },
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
  if (lookups.unknown.length > 0) {
    const unknown = lookups.unknown;
    throw new PlatformError(
      404,
      "unknown_symbol",
      `The market data source knows no ${unknown.length === 1 ? "symbol" : "symbols"} ${unknown.join(", ")}, so no data of ${unknown.length === 1 ? "it" : "them"} is fetched. Use the Yahoo form of a symbol, such as BRK-B.`,
    );
  }
  failures.push(...lookups.failures);
  const notAdded = new Set(lookups.failures.map((failure) => failure.symbol));
  const coverage = await loadCoverage(db, symbols);
  const lastBars = new Map(
    (
      await db
        .select({ symbol: dailyBars.symbol, date: max(dailyBars.date) })
        .from(dailyBars)
        .where(inArray(dailyBars.symbol, symbols))
        .groupBy(dailyBars.symbol)
    ).map((row) => [row.symbol, row.date ?? undefined]),
  );
  const ended = lastEndedSession(now);

  await mapLimited(merged, CONCURRENCY, async (want) => {
    if (notAdded.has(want.symbol)) return;
    const dayBefore =
      want.before === undefined ? ended : addDays(want.before, -1);
    const target = dayBefore < ended ? dayBefore : ended;
    const covered = coverage.get(want.symbol);
    const wanted =
      want.from ?? covered?.fetchedFrom ?? defaultReadStart(addDays(target, 1));
    const from = wanted < target ? wanted : target;
    let fetchFrom: string | undefined;
    if (!covered || from < covered.fetchedFrom) {
      fetchFrom = from;
    } else if (force || covered.fetchedThrough < target) {
      fetchFrom = addDays(
        lastBars.get(want.symbol) ?? covered.fetchedThrough,
        -OVERLAP_DAYS,
      );
    }
    if (fetchFrom === undefined) return;
    try {
      const counts = await fetchPrices(db, provider, {
        symbol: want.symbol,
        from: fetchFrom,
        now,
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
