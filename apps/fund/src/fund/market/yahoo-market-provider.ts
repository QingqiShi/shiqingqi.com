import YahooFinance from "yahoo-finance2";
import { z } from "zod";
import { exchangeDate } from "./exchange-date.ts";
import { gicsSector } from "./gics-sector.ts";
import type {
  DividendDates,
  InstrumentProfile,
  LiveQuote,
  MarketProvider,
  MarketState,
  PriceHistory,
  QuotePrice,
} from "./types.ts";
import { UnusablePricesError } from "./unusable-prices-error.ts";
import { withRetries } from "./with-retries.ts";
import { yahooScreen } from "./yahoo-screen.ts";

const PROFILE_MODULES = ["assetProfile"] as const;
/** Yahoo's error for a symbol it does not know. Retrying does not change it. */
const NO_DATA = /No data found/;

/**
 * The chart Yahoo returns for a symbol it lists but has no prices for, such
 * as a company that now trades under a new symbol. The chart has no currency
 * and no trading days, so the library throws a schema validation error.
 */
const emptyChartRefusal = z.object({
  name: z.literal("FailedYahooValidationError"),
  result: z.object({
    meta: z.object({ currency: z.null() }),
    timestamp: z.array(z.unknown()).max(0).optional(),
  }),
});

/** Turns a chart error that means the source has no prices for `symbol` into `UnusablePricesError`, and returns any other error unchanged. */
export function noPricesOr(symbol: string, error: unknown): unknown {
  return NO_DATA.test(String(error)) ||
    emptyChartRefusal.safeParse(error).success
    ? new UnusablePricesError(
        symbol,
        `The market data source lists ${symbol} but has no prices for it. It may have stopped trading, or now trade under a new symbol.`,
      )
    : error;
}

const quoteNameSchema = z.object({
  longName: z.string().nullish(),
  shortName: z.string().nullish(),
});

/** Yahoo's states: `PREPRE` is the night before the pre-market, and `POSTPOST` the evening after the post-market. */
const MARKET_STATES = new Map<string, MarketState>([
  ["PRE", "pre"],
  ["REGULAR", "regular"],
  ["POST", "post"],
  ["POSTPOST", "post"],
  ["PREPRE", "closed"],
  ["CLOSED", "closed"],
]);

const liveQuoteSchema = z.object({
  symbol: z.string(),
  marketState: z.string().nullish(),
  preMarketPrice: z.number().nullish(),
  preMarketTime: z.date().nullish(),
  regularMarketPrice: z.number().nullish(),
  regularMarketTime: z.date().nullish(),
  postMarketPrice: z.number().nullish(),
  postMarketTime: z.date().nullish(),
});

function finite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function quotePrice(
  price: number | null | undefined,
  time: Date | null | undefined,
): QuotePrice | null {
  const value = finite(price);
  return value === null || time === null || time === undefined
    ? null
    : { price: value, time: time.toISOString() };
}

const dividendDatesSchema = z.object({
  exDividendDate: z.date().nullish(),
  dividendDate: z.date().nullish(),
});

/**
 * The dates in Yahoo's `calendarEvents`, which gives each day as midnight
 * UTC. Yahoo can name the next ex-date while it still has the pay date of the
 * dividend before, so a pay date before the ex-date counts as not given.
 */
export function dividendDatesOf(calendarEvents: unknown): DividendDates | null {
  const { exDividendDate, dividendDate } =
    dividendDatesSchema.parse(calendarEvents);
  if (!exDividendDate || !dividendDate || dividendDate < exDividendDate) {
    return null;
  }
  return {
    exDate: exchangeDate(exDividendDate, "UTC"),
    payDate: exchangeDate(dividendDate, "UTC"),
  };
}

/** A `MarketProvider` over Yahoo Finance. */
export function yahooMarketProvider(
  yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] }),
): MarketProvider {
  return {
    source: "yahoo",

    async priceHistory(symbol, { from, to }): Promise<PriceHistory> {
      const chart = await withRetries(
        () =>
          yf
            .chart(symbol, {
              period1: from,
              period2: to,
              interval: "1d",
              events: "div|split",
            })
            .catch((error: unknown) => {
              throw noPricesOr(symbol, error);
            }),
        (error) => !(error instanceof UnusablePricesError),
      );
      const { meta } = chart;
      return {
        quoteCurrency: meta.currency,
        timeZone: meta.exchangeTimezoneName,
        regularSession: {
          start: meta.currentTradingPeriod.regular.start.toISOString(),
          end: meta.currentTradingPeriod.regular.end.toISOString(),
        },
        bars: chart.quotes.map((quote) => ({
          time: quote.date.toISOString(),
          open: finite(quote.open),
          high: finite(quote.high),
          low: finite(quote.low),
          close: finite(quote.close),
          adjClose: finite(quote.adjclose),
          volume: finite(quote.volume),
        })),
        dividends: (chart.events?.dividends ?? []).map((dividend) => ({
          time: dividend.date.toISOString(),
          amount: dividend.amount,
        })),
        splits: (chart.events?.splits ?? []).map((split) => ({
          time: split.date.toISOString(),
          numerator: split.numerator,
          denominator: split.denominator,
        })),
      };
    },

    async profile(symbol): Promise<InstrumentProfile | null> {
      // The source leaves out a symbol it does not know.
      const found: unknown = (await yf.quote([symbol])).at(0);
      if (found === undefined) return null;
      const quote = quoteNameSchema.parse(found);
      const assetProfile = await yf
        .quoteSummary(symbol, { modules: [...PROFILE_MODULES] })
        .then((summary) => summary.assetProfile)
        .catch(() => undefined);
      const sector = assetProfile?.sector;
      return {
        name: quote.longName ?? quote.shortName ?? symbol,
        sector: sector === undefined ? null : gicsSector(sector),
        industry: assetProfile?.industry ?? null,
      };
    },

    async latestDividendDates(symbol) {
      const { calendarEvents } = await withRetries(() =>
        yf.quoteSummary(symbol, { modules: ["calendarEvents"] }),
      );
      return calendarEvents === undefined
        ? null
        : dividendDatesOf(calendarEvents);
    },

    async quotes(symbols): Promise<LiveQuote[]> {
      if (symbols.length === 0) return [];
      const found: unknown = await withRetries(() =>
        yf.quote([...symbols], { return: "array" }),
      );
      return z
        .array(liveQuoteSchema)
        .parse(found)
        .map((quote) => ({
          symbol: quote.symbol,
          marketState: MARKET_STATES.get(quote.marketState ?? "") ?? null,
          pre: quotePrice(quote.preMarketPrice, quote.preMarketTime),
          regular: quotePrice(
            quote.regularMarketPrice,
            quote.regularMarketTime,
          ),
          post: quotePrice(quote.postMarketPrice, quote.postMarketTime),
        }));
    },

    screen: (criteria) => yahooScreen(yf, criteria),
  };
}
