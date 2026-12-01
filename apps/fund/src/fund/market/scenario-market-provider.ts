import type { ScenarioPrices } from "#src/scenario/scenario-marker.ts";
import { exchangeDate } from "./exchange-date.ts";
import type { MarketProvider, RawBar } from "./types.ts";

/**
 * The source with a scenario's bars in place of its own for the symbols
 * the scenario names, from the scenario's first date on: the source's bars
 * after that date are left out too. Dividends, splits, profiles and every
 * other symbol come from the source as they are.
 */
export function scenarioMarketProvider(
  real: MarketProvider,
  prices: ScenarioPrices,
): MarketProvider {
  return {
    source: real.source,
    profile: (symbol) => real.profile(symbol),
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
