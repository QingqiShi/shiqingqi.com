import { fetchHistory, type FetchedPrices } from "./fetch-prices.ts";
import { lastEndedTradingDay } from "./last-ended-trading-day.ts";
import type { MarketProvider } from "./types.ts";

/** The prices of `symbol` from `from` up to `now`, from the source; null when it gives none. It rejects when the source does not answer. */
export type LivePrices = (want: {
  symbol: string;
  from: string;
  now: Date;
}) => Promise<FetchedPrices | null>;

const MISS_MS = 60_000;

interface Kept {
  from: string;
  tradingDay: string;
  missed: { at: number | null };
  prices: Promise<FetchedPrices | null>;
}

const bySource = new WeakMap<MarketProvider, LivePrices>();

/**
 * Returns the function that reads the prices of the symbols that the
 * database does not store, as the order sheets and a proposal read them.
 * Every request that asks for the same `provider` gets the same function.
 * A fetch is reused until the market next closes. When the source gave
 * nothing for a symbol or did not answer, it is asked again after a minute,
 * so that a source that does not answer slows at most one page a minute,
 * not every page.
 */
export function livePricesOf(provider: MarketProvider): LivePrices {
  const known = bySource.get(provider);
  if (known !== undefined) return known;
  const kept = new Map<string, Kept>();
  const live: LivePrices = ({ symbol, from, now }) => {
    const tradingDay = lastEndedTradingDay(now);
    const held = kept.get(symbol);
    if (
      held !== undefined &&
      held.from <= from &&
      held.tradingDay === tradingDay &&
      (held.missed.at === null || now.getTime() - held.missed.at < MISS_MS)
    ) {
      return held.prices;
    }
    const missed: Kept["missed"] = { at: null };
    const prices = fetchHistory(provider, { symbol, from, now }).then(
      (fetched) => {
        if (fetched.bars.length > 0) return fetched;
        missed.at = now.getTime();
        return null;
      },
      (error: unknown) => {
        missed.at = now.getTime();
        throw error;
      },
    );
    kept.set(symbol, { from, tradingDay, missed, prices });
    return prices;
  };
  bySource.set(provider, live);
  return live;
}
