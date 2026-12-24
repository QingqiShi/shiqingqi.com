import type {
  ScenarioPrices,
  ScenarioQuotes,
} from "#src/scenario/scenario-marker.ts";
import { exchangeDate } from "./exchange-date.ts";
import type { MarketProvider, RawBar } from "./types.ts";

/**
 * The source with a scenario's data in place of its own. For each symbol
 * that the scenario names, the scenario's bars replace the source's bars
 * from the scenario's first date on, and the source's bars from that date
 * are dropped. The scenario's quotes replace the source's quotes for the
 * symbols they name. Dividends, splits, profiles and every other symbol
 * come unchanged from the source. The screen is empty, because the source's
 * screen is of today's market and not of the scenario's days.
 */
export function scenarioMarketProvider(
  real: MarketProvider,
  prices: ScenarioPrices,
  quotes: ScenarioQuotes = {},
): MarketProvider {
  return {
    source: real.source,
    profile: (symbol) => real.profile(symbol),
    latestDividendDates: (symbol) => real.latestDividendDates(symbol),
    screen: () =>
      Promise.resolve({
        sessionDate: null,
        standing: { stocks: [], total: 0 },
        movers: { stocks: [], total: 0 },
      }),
    async quotes(symbols) {
      const own = symbols.filter((symbol) => Object.hasOwn(quotes, symbol));
      const fetched = await real.quotes(
        symbols.filter((symbol) => !own.includes(symbol)),
      );
      return [
        ...fetched,
        ...own.map((symbol) => ({ symbol, ...quotes[symbol] })),
      ];
    },
    async priceHistory(symbol, range) {
      const history = await real.priceHistory(symbol, range);
      if (!Object.hasOwn(prices, symbol)) return history;
      const scenario = prices[symbol];
      const last = exchangeDate(range.to, history.timeZone);
      const before = history.bars.filter(
        (bar) =>
          exchangeDate(new Date(bar.time), history.timeZone) < scenario.from,
      );
      const replaced: RawBar[] = scenario.bars
        .filter((bar) => bar.date >= range.from && bar.date <= last)
        .map((bar) => ({
          time: bar.time,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          adjClose: bar.close,
          volume: bar.volume,
        }));
      return { ...history, bars: [...before, ...replaced] };
    },
  };
}
