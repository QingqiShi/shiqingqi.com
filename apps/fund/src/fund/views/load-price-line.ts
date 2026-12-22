import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { addDays } from "../ledger/add-days.ts";
import { loadConfirmedSplits } from "../ledger/load-confirmed-splits.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import type { FetchedPrices } from "../market/fetch-prices.ts";
import { getCloses } from "../market/get-closes.ts";
import { getSplits } from "../market/get-splits.ts";
import { livePricesOf } from "../market/live-prices-of.ts";
import { asTraded } from "../market/source-bars.ts";
import type { MarketProvider } from "../market/types.ts";
import type { Close } from "../types.ts";
import { marketToday } from "./market-today.ts";
import { thinCloses, type PriceLine } from "./price-points.ts";

/** The splits of a stock, one for each date: where both lists have one, that of `inData`. */
function mergedSplits(
  symbol: string,
  known: readonly LedgerSplit[],
  inData: readonly Omit<LedgerSplit, "symbol">[],
): LedgerSplit[] {
  const byDate = new Map(
    [...known, ...inData].map(({ date, numerator, denominator }) => [
      date,
      { symbol, date, numerator, denominator },
    ]),
  );
  return [...byDate.values()];
}

/** The splits of a stock that its prices show: those of the price data, and those that only the user recorded so far. */
export async function loadPriceSplits(
  db: FundDb,
  symbol: string,
): Promise<LedgerSplit[]> {
  const [inData, confirmed] = await Promise.all([
    getSplits(db, [symbol]),
    loadConfirmedSplits(db),
  ]);
  return mergedSplits(
    symbol,
    confirmed.filter((split) => split.symbol === symbol),
    inData,
  );
}

/** The last final close of a stock that the database has. */
export async function loadLatestClose(
  db: FundDb,
  symbol: string,
  today: string,
): Promise<Close | null> {
  const range = { before: addDays(today, 1), tradingDays: 1 };
  return (await getCloses(db, [symbol], range)).get(symbol)?.at(-1) ?? null;
}

/** The stored closes, and from `from` on the fetched close, as traded, of each date that has none stored. */
function withFetched(
  stored: readonly Close[],
  { bars, splits, fetchedAt }: FetchedPrices,
  from: string,
): Close[] {
  const byDate = new Map<string, Close>(
    [
      ...bars
        .filter(({ date }) => date >= from)
        .map((bar) => asTraded({ ...bar, fetchedAt }, splits)),
      ...stored,
    ].map((row) => [row.date, row]),
  );
  return [...byDate.values()].toSorted((a, b) => a.date.localeCompare(b.date));
}

/**
 * The closes of a stock from `from`, a trading day, to draw them. The
 * database keeps a stock's closes only from the first day that the fund
 * needs them, so the ones before it come from the source, which stores
 * nothing. When the source does not answer, the line is the stored closes.
 * `kept` are the dates that the drawing marks.
 */
export async function loadPriceLine(
  db: FundDb,
  {
    symbol,
    from,
    kept,
    splits: known,
    provider,
    now,
  }: {
    symbol: string;
    from: string;
    kept: readonly string[];
    /** What `loadPriceSplits` gave; null when the caller has not read them. */
    splits: readonly LedgerSplit[] | null;
    provider: MarketProvider;
    now: Date;
  },
): Promise<PriceLine> {
  const range = { from, before: addDays(marketToday(now), 1) };
  const [closesOf, splits] = await Promise.all([
    getCloses(db, [symbol], range),
    known ?? loadPriceSplits(db, symbol),
  ]);
  const stored = closesOf.get(symbol) ?? [];
  const isStored = stored.length > 0 && stored[0].date <= from;
  const fetched = isStored
    ? null
    : await livePricesOf(provider)({ symbol, from, now }).catch(() => null);
  const closes = fetched === null ? stored : withFetched(stored, fetched, from);
  return {
    symbol,
    closes: thinCloses(
      closes.map(({ date, close }) => ({ date, close })),
      new Set(kept),
    ),
    splits: mergedSplits(symbol, splits, fetched?.splits ?? []),
  };
}
