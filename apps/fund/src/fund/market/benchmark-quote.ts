import { addDays } from "../ledger/add-days.ts";
import { BENCHMARK_SYMBOL, MARKET_TIME_ZONE } from "../trading-terms.ts";
import { exchangeDate } from "./exchange-date.ts";
import { fetchHistory } from "./fetch-prices.ts";
import { marketClosed } from "./market-closed.ts";
import { marketOpen } from "./market-open.ts";
import type { MarketProvider } from "./types.ts";

/** The benchmark price at which a deposit buys its shares, and the time that price is as of. */
export interface BenchmarkQuote {
  price: number;
  pricedAt: Date;
}

/**
 * The benchmark's price for a deposit dated `date` and recorded at `now`.
 * It is priced at the earlier of `now` and the open of `date`, at the close
 * of the last trading day that had ended by then. So a deposit made before
 * the open, and a deposit recorded later for a past date, both buy at the
 * close before the open, as the user's starting deposit did.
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
