import { parseDay } from "../ledger/add-days.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type {
  LiveQuote,
  MarketProvider,
  MarketScreen,
  RawBar,
} from "../market/types.ts";
import { UnusablePricesError } from "../market/unusable-prices-error.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Split } from "../types.ts";

const HOUR_MS = 3_600_000;

export interface FakeMarket {
  /** Closes as traded on each date, by symbol. A bar's open equals its close, its high is 2% above it and its low is 2% below it. */
  closes?: Record<string, readonly (readonly [string, number])[]>;
  splits?: Record<string, readonly Omit<Split, "symbol">[]>;
  /** Cash per share as paid on the ex-date. */
  dividends?: Record<
    string,
    readonly { exDate: string; amount: number; payDate?: string }[]
  >;
  /** Symbols for which every call fails, as when the source does not answer. */
  failing?: readonly string[];
  /** Symbols that the source lists but has no prices for, such as a company that now trades under a new symbol. */
  noPrices?: readonly string[];
  /** The latest prices, by symbol. */
  quotes?: Record<string, Omit<LiveQuote, "symbol">>;
  /** What the screen answers; empty when not given. `failing` makes the screen fail when it names `screen`. */
  screen?: MarketScreen;
}

const EMPTY_SCREEN: MarketScreen = {
  sessionDate: null,
  standing: { stocks: [], total: 0 },
  movers: { stocks: [], total: 0 },
};

export interface ProviderCall {
  kind: "prices";
  symbol: string;
  from?: string;
  to: Date;
}

/** The UTC instant, as an ISO string, that is `hour` (fractional) in New York on `date`. */
function newYorkTime(date: string, hour: number): string {
  const noon = new Date(parseDay(date) + 12 * HOUR_MS);
  const newYorkNoon = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: MARKET_TIME_ZONE,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(noon),
  );
  const offset = 12 - newYorkNoon;
  return new Date(parseDay(date) + (hour + offset) * HOUR_MS).toISOString();
}

/**
 * A market data source for tests. `calls` logs each call. Like Yahoo, it
 * divides each price before a split by the split's ratio once the split has
 * happened by `to`, and returns only the splits and dividends inside the
 * range that was asked for.
 */
export function fakeMarketProvider(
  market: FakeMarket = {},
): MarketProvider & { calls: ProviderCall[] } {
  const calls: ProviderCall[] = [];
  const fail = (symbol: string) => {
    if (market.failing?.includes(symbol)) {
      throw new Error("The source did not answer (test)");
    }
  };
  return {
    source: "test",
    calls,
    priceHistory: (symbol, { from, to }) => {
      calls.push({ kind: "prices", symbol, from, to });
      fail(symbol);
      if (market.noPrices?.includes(symbol)) {
        return Promise.reject(
          new UnusablePricesError(symbol, `No prices for ${symbol} (test).`),
        );
      }
      const last = exchangeDate(to, MARKET_TIME_ZONE);
      const inRange = (date: string) => date >= from && date <= last;
      const splits = market.splits?.[symbol] ?? [];
      const restated = (date: string) =>
        splits
          .filter((split) => split.date > date && split.date <= last)
          .reduce((factor, s) => factor * (s.numerator / s.denominator), 1);
      const bars: RawBar[] = (market.closes?.[symbol] ?? [])
        .filter(([date]) => inRange(date))
        .map(([date, close]) => {
          const factor = restated(date);
          const price = close / factor;
          return {
            time: newYorkTime(date, 9.5),
            open: price,
            high: price * 1.02,
            low: price * 0.98,
            close: price,
            adjClose: price,
            volume: 800_000 * factor,
          };
        });
      return Promise.resolve({
        quoteCurrency: "USD",
        timeZone: MARKET_TIME_ZONE,
        regularSession: {
          start: newYorkTime(last, 9.5),
          end: newYorkTime(last, 16),
        },
        bars,
        dividends: (market.dividends?.[symbol] ?? [])
          .filter(({ exDate }) => inRange(exDate))
          .map(({ exDate, amount }) => ({
            time: newYorkTime(exDate, 9.5),
            amount: amount / restated(exDate),
          })),
        splits: splits
          .filter((split) => inRange(split.date))
          .map(({ date, numerator, denominator }) => ({
            time: newYorkTime(date, 9.5),
            numerator,
            denominator,
          })),
      });
    },
    profile: (symbol) =>
      Promise.resolve(
        market.closes?.[symbol] === undefined &&
          !market.noPrices?.includes(symbol)
          ? null
          : { name: `${symbol} Inc.`, sector: null, industry: null },
      ),
    latestDividendDates: (symbol) => {
      fail(symbol);
      const latest = market.dividends?.[symbol]?.at(-1);
      return Promise.resolve(
        latest?.payDate === undefined
          ? null
          : { exDate: latest.exDate, payDate: latest.payDate },
      );
    },
    quotes: (symbols) => {
      for (const symbol of symbols) fail(symbol);
      return Promise.resolve(
        symbols.flatMap((symbol) => {
          const quote = market.quotes?.[symbol];
          return quote === undefined ? [] : [{ symbol, ...quote }];
        }),
      );
    },
    screen: () => {
      fail("screen");
      return Promise.resolve(market.screen ?? EMPTY_SCREEN);
    },
  };
}
