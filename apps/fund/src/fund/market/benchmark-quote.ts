import { addDays } from "../ledger/add-days.ts";
import { BENCHMARK_SYMBOL, MARKET_TIME_ZONE } from "../trading-terms.ts";
import { exchangeDate } from "./exchange-date.ts";
import { fetchHistory } from "./fetch-prices.ts";
import { marketClosed } from "./market-closed.ts";
import { marketOpen } from "./market-open.ts";
import type { MarketProvider } from "./types.ts";

/** The benchmark's price that a deposit buys its shares at, and the moment it is of. */
export interface BenchmarkQuote {
  price: number;
  pricedAt: Date;
}

/**
 * The benchmark's price for a deposit dated `date` and recorded at `now`:
 * at the earlier of `now` and the open of `date`, so a deposit made before
 * the open, or a made-up one of a past date, buys at the close of the last
 * trading day that ended by then, as the user's starting deposit did.
 */
export async function benchmarkQuote(
  provider: MarketProvider,
  { date, now }: { date: string; now: Date },
): Promise<BenchmarkQuote> {
  const open = marketOpen(date);
  const pricedAt = open < now ? open : now;
  const { bars } = await fetchHistory(provider, {
    symbol: BENCHMARK_SYMBOL,
    from: addDays(exchangeDate(pricedAt, MARKET_TIME_ZONE), -10),
    now: pricedAt,
  });
  const last = bars.filter((bar) => marketClosed(bar.date, pricedAt)).at(-1);
  if (last === undefined) {
    throw new Error(
      `The source gave no close of ${BENCHMARK_SYMBOL} before ${pricedAt.toISOString()}, so the deposit's benchmark shares cannot be set.`,
    );
  }
  return { price: last.close, pricedAt };
}
