import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { useLiveValuation } from "./live-prices.tsx";
import type { ChartPoint } from "./nav-plot.tsx";

/**
 * The points of the value chart: the closes, and last the fund now, as the
 * headline values it. Once `LivePrices` has the latest prices, the point for
 * now (`live`) is the fund at them; until then, the points are `history`.
 */
export function useChartPoints(history: readonly ChartPoint[]): {
  points: readonly ChartPoint[];
  live: ChartPoint | null;
} {
  const valuation = useLiveValuation();
  if (valuation?.returnPct == null) return { points: history, live: null };
  const live: ChartPoint = {
    date: exchangeDate(new Date(valuation.at), MARKET_TIME_ZONE),
    nav: valuation.nav,
    teamExpenses: valuation.teamExpenses,
    benchmark: valuation.benchmark,
    returnPct: valuation.returnPct,
    benchmarkPct: valuation.benchmarkPct,
    now: true,
  };
  return { points: [...history.filter((point) => !point.now), live], live };
}
