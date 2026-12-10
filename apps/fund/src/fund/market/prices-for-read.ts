import { mapLimited } from "@tuja/concurrency/map-limited";
import { inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { ServerError } from "../server-error.ts";
import { storedPriceStarts } from "./book-symbols.ts";
import { dataFailure, type DataFailure } from "./data-failure.ts";
import { defaultReadStart } from "./default-read-start.ts";
import {
  ensurePrices,
  loadCoverage,
  unknownSymbols,
  wantThrough,
  type Coverage,
  type StoreWant,
} from "./ensure-prices.ts";
import { fetchHistory, type FetchedPrices } from "./fetch-prices.ts";
import { lastEndedTradingDay } from "./last-ended-trading-day.ts";
import type { MarketProvider } from "./types.ts";
import type { UnstoredPrices } from "./unstored-rows.ts";

const CONCURRENCY = 4;

/**
 * The prices a reader needs: every date from `from` up to the day before
 * `before`, or up to the last ended trading day when that is earlier. With
 * no `from`, it starts a year back.
 */
export interface PriceWant {
  symbol: string;
  from?: string;
  before?: string;
}

export interface ReadCoverage {
  /** By symbol: the dates the source was asked for. A date in it with no bar was not a trading day. */
  coverage: Record<string, Coverage>;
  /** Only when a fetch failed: the data of these symbols may be stale or missing. */
  fetchFailures?: DataFailure[];
}

export interface PricesRead {
  /** What the agent is told of the fetches. */
  read: ReadCoverage;
  /** What the read fetched and did not store: give it to `getCloses`, `sourceBars`, `getDividends` and `getSplits`. */
  unstored: UnstoredPrices;
}

function earlier(a: string, b: string): string {
  return a < b ? a : b;
}

function later(a: string, b: string): string {
  return a > b ? a : b;
}

/** Fetches for one read only, storing nothing. When a symbol gives no bars, its profile is looked up at the source, to find out whether the source knows it. */
async function fetchUnstored(
  db: FundDb,
  {
    provider,
    now,
    wants,
  }: {
    provider: MarketProvider;
    now: Date;
    wants: ReadonlyMap<string, string>;
  },
): Promise<{
  unstored: Map<string, FetchedPrices>;
  failures: DataFailure[];
  unknown: string[];
}> {
  const symbols = [...wants.keys()];
  const known = new Set(
    symbols.length === 0
      ? []
      : (
          await db
            .select({ symbol: instruments.symbol })
            .from(instruments)
            .where(inArray(instruments.symbol, symbols))
        ).map((row) => row.symbol),
  );
  const unstored = new Map<string, FetchedPrices>();
  const failures: DataFailure[] = [];
  const unknown: string[] = [];
  await mapLimited([...wants], CONCURRENCY, async ([symbol, from]) => {
    let fetched: FetchedPrices | undefined;
    let failure: unknown;
    try {
      fetched = await fetchHistory(provider, { symbol, from, now });
    } catch (error) {
      failure = error;
    }
    if (
      known.has(symbol) ||
      (fetched !== undefined && fetched.bars.length > 0)
    ) {
      if (fetched === undefined) {
        failures.push(dataFailure(symbol, "prices", failure));
      } else {
        unstored.set(symbol, fetched);
      }
      return;
    }
    const profile = await provider.profile(symbol).catch(() => undefined);
    if (profile === null) {
      unknown.push(symbol);
    } else if (fetched === undefined) {
      failures.push(dataFailure(symbol, "prices", failure));
    } else {
      unstored.set(symbol, fetched);
    }
  });
  return { unstored, failures, unknown: unknown.sort() };
}

function readRanges(
  wants: readonly PriceWant[],
  now: Date,
): Map<string, { from: string; through: string }> {
  const ranges = new Map<string, { from: string; through: string }>();
  for (const want of wants) {
    const through = wantThrough(want.before, now);
    const from = earlier(
      want.from ?? defaultReadStart(addDays(through, 1)),
      through,
    );
    const seen = ranges.get(want.symbol);
    ranges.set(
      want.symbol,
      seen === undefined
        ? { from, through }
        : {
            from: earlier(seen.from, from),
            through: later(seen.through, through),
          },
    );
  }
  return ranges;
}

function readDenial(
  failures: readonly DataFailure[],
  then: (names: string) => string,
) {
  const names = failures.map((failure) => failure.symbol).join(", ");
  if (failures.every((failure) => failure.final === true)) {
    return new ServerError(
      404,
      "unusable_prices",
      failures.map((failure) => failure.note).join(" "),
    );
  }
  return new ServerError(
    502,
    "source_unavailable",
    `The market data source did not answer for ${names} (${failures.map((failure) => failure.error).join("; ")}), ${then(names)}`,
  );
}

/**
 * Fetches every symbol of a read from the source, for that read only, and
 * stores nothing. What an agent reads of whole trading days comes from the
 * source, because the database keeps only the closes that value the fund
 * (the user's rule, 2026-12-05). A symbol that the source fails for is
 * named in `fetchFailures` and has no data. The read is denied only when
 * the source gave nothing at all.
 */
export async function pricesFromSource(
  db: FundDb,
  {
    provider,
    now,
    wants,
  }: { provider: MarketProvider; now: Date; wants: readonly PriceWant[] },
): Promise<PricesRead> {
  const ranges = readRanges(wants, now);
  const fetched = await fetchUnstored(db, {
    provider,
    now,
    wants: new Map([...ranges].map(([symbol, { from }]) => [symbol, from])),
  });
  if (fetched.unknown.length > 0) throw unknownSymbols(fetched.unknown);
  const failures = fetched.failures.sort((a, b) =>
    a.symbol.localeCompare(b.symbol),
  );
  if (fetched.unstored.size === 0 && failures.length > 0) {
    throw readDenial(
      failures,
      () => "so nothing can be read now. Try again in a moment.",
    );
  }
  return {
    read: {
      coverage: Object.fromEntries(
        [...fetched.unstored].map(([symbol, prices]) => [
          symbol,
          {
            fetchedFrom: prices.from,
            fetchedThrough: lastEndedTradingDay(now),
            fetchedAt: now,
          },
        ]),
      ),
      ...(failures.length === 0 ? {} : { fetchFailures: failures }),
    },
    unstored: fetched.unstored,
  };
}

/**
 * Gets what a read of prices needs, before the read. Prices that the site
 * or the book needs (`storedPriceStarts`) are fetched and stored when they
 * are not stored yet, as `ensurePrices` does. Any other symbol, and the
 * dates of a stored symbol before the date from which the book needs it,
 * are fetched from the source for this read only and are not stored (the
 * user's rule, 2026-12-05). When the source fails for a symbol that has
 * nothing stored, the read is denied, because an empty answer would look
 * like a symbol with no data.
 */
export async function pricesForRead(
  db: FundDb,
  {
    provider,
    now,
    wants,
  }: { provider: MarketProvider; now: Date; wants: readonly PriceWant[] },
): Promise<PricesRead> {
  const starts = await storedPriceStarts(db);
  const ranges = readRanges(wants, now);
  const toStore: StoreWant[] = [];
  for (const want of wants) {
    const through = wantThrough(want.before, now);
    const from = earlier(
      want.from ?? defaultReadStart(addDays(through, 1)),
      through,
    );
    const storeFrom = starts.get(want.symbol);
    if (storeFrom !== undefined && through >= storeFrom) {
      toStore.push({
        symbol: want.symbol,
        from: later(from, storeFrom),
        before: want.before,
      });
    }
  }
  const ensured = await ensurePrices(db, { provider, now, wants: toStore });
  const stored = await loadCoverage(db, [...ranges.keys()]);
  const toFetch = new Map<string, string>();
  for (const [symbol, { from, through }] of ranges) {
    const covered = stored.get(symbol);
    if (
      covered === undefined ||
      covered.fetchedFrom > from ||
      covered.fetchedThrough < through
    ) {
      toFetch.set(symbol, from);
    }
  }
  const fetched = await fetchUnstored(db, { provider, now, wants: toFetch });
  if (fetched.unknown.length > 0) throw unknownSymbols(fetched.unknown);
  const failures = [...ensured.failures, ...fetched.failures]
    .filter(
      (failure, index, all) =>
        all.findIndex((other) => other.symbol === failure.symbol) === index,
    )
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
  const coverage = new Map(stored);
  for (const [symbol, prices] of fetched.unstored) {
    coverage.set(symbol, {
      fetchedFrom: prices.from,
      fetchedThrough: lastEndedTradingDay(now),
      fetchedAt: now,
    });
  }
  const missing = failures.filter((failure) => !coverage.has(failure.symbol));
  if (missing.length > 0) {
    throw readDenial(
      missing,
      (names) =>
        `and nothing of ${names} is stored. Try again in a moment, or leave ${names} out to read the others.`,
    );
  }
  return {
    read: {
      coverage: Object.fromEntries(coverage),
      ...(failures.length === 0 ? {} : { fetchFailures: failures }),
    },
    unstored: fetched.unstored,
  };
}
