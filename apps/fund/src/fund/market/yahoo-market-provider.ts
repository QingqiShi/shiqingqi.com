import YahooFinance from "yahoo-finance2";
import { z } from "zod";
import { gicsSector } from "./gics-sector.ts";
import type {
  InstrumentProfile,
  MarketProvider,
  PriceHistory,
} from "./types.ts";
import { withRetries } from "./with-retries.ts";

const PROFILE_MODULES = ["assetProfile"] as const;
/** Yahoo's answer for a symbol it does not know, which asking again does not change. */
const NO_DATA = /No data found/;

const quoteNameSchema = z.object({
  longName: z.string().nullish(),
  shortName: z.string().nullish(),
});

function finite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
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
          yf.chart(symbol, {
            period1: from,
            period2: to,
            interval: "1d",
            events: "div|split",
          }),
        (error) => !NO_DATA.test(String(error)),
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
  };
}
