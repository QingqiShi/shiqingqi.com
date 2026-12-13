import type { FundDb } from "#src/db/types.ts";
import { addDays } from "../ledger/add-days.ts";
import { lastOnOrBefore } from "../ledger/last-on-or-before.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import type { FetchedPrices } from "../market/fetch-prices.ts";
import { getCloses, type CloseRange } from "../market/get-closes.ts";
import { livePricesOf } from "../market/live-prices-of.ts";
import type { MarketProvider } from "../market/types.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";

export interface PriceOn {
  close: number;
  date: string;
}

export interface RecordPrices {
  /** The latest final close of a symbol, or of the benchmark; null when neither the database nor the source has one. */
  latest: (symbol: string) => PriceOn | null;
  /** The benchmark's close on `date`, or on the trading day before it. */
  benchmarkOn: (date: string) => PriceOn | null;
}

/**
 * The closes of `range` for each of `symbols`: the stored ones, and for a
 * symbol with none stored, the source's, which are not stored. A symbol
 * that the source cannot give has no closes, so a page still shows when the
 * source is down.
 */
async function closesOf(
  db: FundDb,
  symbols: readonly string[],
  range: CloseRange & { from: string },
  { provider, now }: { provider: MarketProvider; now: Date },
) {
  const stored = await getCloses(db, symbols, range);
  const missing = symbols.filter(
    (symbol) => (stored.get(symbol) ?? []).length === 0,
  );
  if (missing.length === 0) return stored;
  const fetched = new Map<string, FetchedPrices>();
  for (const symbol of missing) {
    const prices = await livePricesOf(provider)({
      symbol,
      from: range.from,
      now,
    }).catch(() => null);
    if (prices !== null) fetched.set(symbol, prices);
  }
  if (fetched.size === 0) return stored;
  const added = await getCloses(db, [...fetched.keys()], range, fetched);
  return new Map([...stored, ...added]);
}

/**
 * Reads what the records of the team's decisions are judged against: the
 * latest close of each of `symbols` and of the benchmark, and the
 * benchmark's closes from `since` on. It reads one close for each stock.
 */
export async function readRecordPrices(
  db: FundDb,
  {
    symbols,
    since,
    provider,
    now,
    today,
  }: {
    symbols: readonly string[];
    /** The earliest date whose benchmark close is needed; null when none is. */
    since: string | null;
    provider: MarketProvider;
    now: Date;
    today: string;
  },
): Promise<RecordPrices> {
  const before = addDays(today, 1);
  const deps = { provider, now };
  const latest = await closesOf(
    db,
    symbols,
    { before, tradingDays: 1, from: priceWindowStart(today) },
    deps,
  );
  const benchmark =
    (
      await closesOf(
        db,
        [BENCHMARK_SYMBOL],
        { before, from: priceWindowStart(since ?? today) },
        deps,
      )
    ).get(BENCHMARK_SYMBOL) ?? [];
  return {
    latest: (symbol) => {
      const last =
        symbol === BENCHMARK_SYMBOL
          ? benchmark.at(-1)
          : latest.get(symbol)?.at(-1);
      return last === undefined ? null : { close: last.close, date: last.date };
    },
    benchmarkOn: (date) => {
      const found = lastOnOrBefore(benchmark, date);
      return found === undefined
        ? null
        : { close: found.close, date: found.date };
    },
  };
}
