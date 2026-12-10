import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { addDays } from "../ledger/add-days.ts";
import { DEPOSIT_KEY } from "../ledger/deposit-key.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { shadowAccount } from "../ledger/shadow-account.ts";
import { valueAtPrices, type PriceOn } from "../ledger/value-at-prices.ts";
import { valuedSymbols } from "../ledger/valued-symbols.ts";
import { storedPriceStarts } from "../market/book-symbols.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { finalisePastTradingDays } from "../market/finalise-past-trading-days.ts";
import { getCloses } from "../market/get-closes.ts";
import { marketPhase, type MarketPhase } from "../market/market-phase.ts";
import type { LiveQuote, MarketProvider } from "../market/types.ts";
import { writeLiveCloses } from "../market/write-live-closes.ts";
import { BENCHMARK_SYMBOL, MARKET_TIME_ZONE } from "../trading-terms.ts";
import { marketToday } from "./market-today.ts";

/** A position at the latest price of its stock. */
export interface LivePosition {
  symbol: string;
  /** Null when no price is known; the position is then at its cost. */
  price: number | null;
  value: number;
  weightPct: number;
  pnl: number;
  pnlPct: number;
}

/** The fund at the latest prices, which the pages show in place of its value at the closes. */
export interface LiveValuation {
  phase: MarketPhase;
  /** The ISO instant of the newest trade in the quotes, which can be of the evening before or of the last trading day; of the read when they have none. */
  at: string;
  nav: number;
  cash: number;
  cashWeightPct: number;
  /** In percent of the money put in. */
  returnPct: number | null;
  /** The S&P 500's shadow account at its latest price, in percent; null when it cannot be compared. */
  benchmarkPct: number | null;
  /** The date of the close that the S&P 500 stays at outside its regular session; null while it trades. */
  benchmarkClose: string | null;
  positions: LivePosition[];
  /** How many closes this read made final: the closes the page shows changed. */
  finalised: number;
}

const QUOTE_TTL_MS = 30_000;

const keptQuotes = new WeakMap<
  MarketProvider,
  { key: string; at: number; quotes: Promise<LiveQuote[]> }
>();

/** The quotes of `symbols`, one fetch for every page that asks within 30 seconds. */
function quotesOf(
  provider: MarketProvider,
  symbols: readonly string[],
  now: Date,
): Promise<LiveQuote[]> {
  const key = [...symbols].sort().join(",");
  const kept = keptQuotes.get(provider);
  if (
    kept !== undefined &&
    kept.key === key &&
    now.getTime() - kept.at < QUOTE_TTL_MS
  ) {
    return kept.quotes;
  }
  const quotes = provider.quotes(symbols);
  keptQuotes.set(provider, { key, at: now.getTime(), quotes });
  quotes.catch(() => {
    keptQuotes.delete(provider);
  });
  return quotes;
}

function newestTrade(quotes: readonly LiveQuote[], now: Date): Date {
  const times = quotes
    .flatMap((quote) => [quote.pre, quote.regular, quote.post])
    .map((price) => (price === null ? Number.NaN : Date.parse(price.time)))
    .filter((time) => time <= now.getTime());
  return times.length === 0 ? now : new Date(Math.max(...times));
}

/** The later of a close and a post-market price: a post-market trade comes after the regular session of its date. */
function latest(
  close: PriceOn | undefined,
  post: LiveQuote["post"] | undefined,
): PriceOn | undefined {
  if (post === null || post === undefined) return close;
  const date = exchangeDate(new Date(post.time), MARKET_TIME_ZONE);
  return close === undefined || date >= close.date
    ? { price: post.price, date }
    : close;
}

/**
 * The fund valued at the latest prices of the stocks it holds and of the
 * S&P 500, for the pages that are open. On the way, it fetches again the
 * past closes that are provisional or missing (`finalisePastTradingDays`),
 * and writes what the quotes give today's row (`writeLiveCloses`): a
 * provisional close before the regular session ends, the final close after it. A
 * post-market price values the fund but is never written; the S&P 500 does
 * not trade outside the regular session, so it stays at its last close.
 * Null before the fund has cash.
 */
export async function loadLiveValuation(
  db: FundDb,
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<LiveValuation | null> {
  const today = marketToday(now);
  const ledger = await loadLedger(db);
  if (!ledger.cashEntries.some((entry) => entry.dedupeKey === DEPOSIT_KEY)) {
    return null;
  }
  const derived = derivePortfolio({ ...ledger, asOf: today });
  const stored = await storedPriceStarts(db);
  const symbols = valuedSymbols(ledger);
  const finalised = await finalisePastTradingDays(db, {
    provider,
    now,
    wants: symbols.flatMap((symbol) => {
      const from = stored.get(symbol);
      return from === undefined ? [] : [{ symbol, from }];
    }),
  });
  const quotes = await quotesOf(
    provider,
    [...derived.positions.map((position) => position.symbol), BENCHMARK_SYMBOL],
    now,
  );
  const written = await writeLiveCloses(db, { quotes, now, stored });
  const [unconfirmed, closes] = await Promise.all([
    loadUnconfirmedSplits(db, { asOf: today }),
    getCloses(db, symbols, {
      before: addDays(today, 1),
      tradingDays: 1,
      provisional: true,
    }),
  ]);
  const posts = new Map(quotes.map((quote) => [quote.symbol, quote.post]));
  const priceOf = (symbol: string) => {
    const close = closes.get(symbol)?.at(-1);
    return latest(
      close && { price: close.close, date: close.date },
      posts.get(symbol),
    );
  };
  const portfolio = valueAtPrices(derived, priceOf, {
    confirmed: ledger.splits,
    unconfirmed,
  });
  const account = shadowAccount(ledger.cashEntries, today);
  const benchmark = priceOf(BENCHMARK_SYMBOL);
  const percentOf = (value: number) =>
    account.invested === 0 ? null : (value / account.invested - 1) * 100;
  const phase = marketPhase(quotes, now);
  return {
    phase,
    at: newestTrade(quotes, now).toISOString(),
    nav: portfolio.nav,
    cash: portfolio.cash,
    cashWeightPct: portfolio.cashWeightPct,
    returnPct: percentOf(portfolio.nav),
    benchmarkPct:
      account.shares === null || benchmark === undefined
        ? null
        : percentOf(account.shares * benchmark.price),
    benchmarkClose:
      phase === "regular" || benchmark === undefined ? null : benchmark.date,
    positions: portfolio.positions.map((position) => ({
      symbol: position.symbol,
      price: position.price,
      value: position.marketValue,
      weightPct: position.weightPct,
      pnl: position.unrealisedPnl,
      pnlPct:
        position.cost === 0
          ? 0
          : (position.unrealisedPnl / position.cost) * 100,
    })),
    finalised: (finalised?.added.bars ?? 0) + written.final,
  };
}
