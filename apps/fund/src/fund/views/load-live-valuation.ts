import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { addDays } from "../ledger/add-days.ts";
import { benchmarkValueOn } from "../ledger/benchmark-value-on.ts";
import { DEPOSIT_KEY } from "../ledger/deposit-key.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadFundRecord } from "../ledger/load-fund-record.ts";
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
import { newestCloseOf } from "../market/newest-close-of.ts";
import type { LiveQuote, MarketProvider } from "../market/types.ts";
import { writeLiveCloses } from "../market/write-live-closes.ts";
import { loadExpensesThrough } from "../team-expenses/load-expenses-by-date.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { BENCHMARK_SYMBOL, MARKET_TIME_ZONE } from "../trading-terms.ts";
import { marketToday } from "./market-today.ts";

/** A position at the latest price of its stock. */
export interface LivePosition {
  symbol: string;
  /** Null when no price is known. The position is then valued at its cost. */
  price: number | null;
  /** The New York date of `price`, whose share units it is in; null when no price is known. */
  priceDate: string | null;
  value: number;
  weightPct: number;
  pnl: number;
  pnlPct: number;
}

/** The fund at the latest prices. The pages show it instead of the fund's value at the closes. */
export interface LiveValuation {
  phase: MarketPhase;
  /** The ISO instant of the newest trade in the quotes. It can be from the previous evening or from the last trading day. When the quotes have no trade, it is the time of this read. */
  at: string;
  nav: number;
  cashWeightPct: number;
  /** The team's expenses from the fund's start up to today, in USD. */
  teamExpenses: number;
  /** The return of the net value, in percent of the money put in; null before the fund's start. */
  returnPct: number | null;
  /** The S&P 500 shadow account at the latest price, in USD. Null before the fund's start, or when the fund cannot be compared. */
  benchmark: number | null;
  /** The return of the S&P 500 shadow account at the latest price, in percent. Null before the fund's start, or when the fund cannot be compared. */
  benchmarkPct: number | null;
  /** The date of the close that the S&P 500 is valued at outside its regular session. Null while it trades. */
  benchmarkClose: string | null;
  positions: LivePosition[];
  /** The date of the newest final close when this was read; null when there is none. */
  newestClose: string | null;
  /** How many closes this read made final. The closes that the page shows have then changed. */
  finalised: number;
}

const QUOTE_TTL_MS = 30_000;

const keptQuotes = new WeakMap<
  MarketProvider,
  { key: string; at: number; quotes: Promise<LiveQuote[]> }
>();

/** The quotes of `symbols`. Pages that ask within 30 seconds share one fetch. */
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

/** The later of a close and a post-market price. A post-market trade happens after the regular session of its date. */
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
 * Values the fund at the latest prices of the stocks it holds and of the
 * S&P 500, for the pages that are open. It also fetches again the past
 * closes that are provisional or missing (`finalisePastTradingDays`). It
 * writes today's close from the quotes (`writeLiveCloses`): a provisional
 * close until the regular session ends, and the final close after it. A
 * post-market price values the fund but is never written. The S&P 500 does
 * not trade outside the regular session, so it stays at its last close.
 * Before the fund's start (`FundStart`) it values the account with no
 * return. Null before the account has its starting deposit.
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
  const unconfirmed = await loadUnconfirmedSplits(db, { asOf: today });
  const valuationSplits = { confirmed: ledger.splits, unconfirmed };
  const record = await loadFundRecord(db, ledger, valuationSplits);
  const teamExpenses = await loadExpensesThrough(db, {
    startedOn: record?.start.date ?? null,
    date: today,
  });
  const derived = derivePortfolio({
    ...ledger,
    asOf: today,
    start: record?.ledgerStart,
  });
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
  const lastCloses = { before: addDays(today, 1), tradingDays: 1 };
  const [closes, finalCloses] = await Promise.all([
    getCloses(db, symbols, { ...lastCloses, provisional: true }),
    getCloses(db, symbols, lastCloses),
  ]);
  const posts = new Map(quotes.map((quote) => [quote.symbol, quote.post]));
  const priceOf = (symbol: string) => {
    const close = closes.get(symbol)?.at(-1);
    return latest(
      close && { price: close.close, date: close.date },
      posts.get(symbol),
    );
  };
  const portfolio = valueAtPrices(derived, priceOf, valuationSplits);
  const account = shadowAccount(record?.deposits ?? [], today);
  const benchmarkBars = closes.get(BENCHMARK_SYMBOL) ?? [];
  const benchmark = benchmarkValueOn(account.shares, benchmarkBars, today);
  const percentOf = (value: number) =>
    record === null || account.invested === 0
      ? null
      : (value / account.invested - 1) * 100;
  const benchmarkPct = benchmark === null ? null : percentOf(benchmark);
  const phase = marketPhase(quotes, now);
  return {
    phase,
    at: newestTrade(quotes, now).toISOString(),
    nav: portfolio.nav,
    cashWeightPct: portfolio.cashWeightPct,
    teamExpenses,
    returnPct: percentOf(netOfExpenses(portfolio.nav, teamExpenses)),
    benchmark: benchmarkPct === null ? null : benchmark,
    benchmarkPct,
    benchmarkClose:
      phase === "regular" ? null : (benchmarkBars.at(-1)?.date ?? null),
    positions: portfolio.positions.map((position) => ({
      symbol: position.symbol,
      price: position.price,
      priceDate: position.priceDate,
      value: position.marketValue,
      weightPct: position.weightPct,
      pnl: position.unrealisedPnl,
      pnlPct:
        position.cost === 0
          ? 0
          : (position.unrealisedPnl / position.cost) * 100,
    })),
    newestClose: newestCloseOf(finalCloses),
    finalised: (finalised?.added.bars ?? 0) + written.final,
  };
}
