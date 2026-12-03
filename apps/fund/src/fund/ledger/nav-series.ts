import { BENCHMARK_SYMBOL } from "../guardrails.ts";
import type { BarsBySymbol } from "../types.ts";
import { derivePortfolio } from "./derive-portfolio.ts";
import { lastOnOrBefore } from "./last-on-or-before.ts";
import type {
  LedgerCashEntry,
  LedgerFill,
  LedgerSpinOff,
  LedgerSplit,
} from "./replay-ledger.ts";
import { roundCents } from "./round-cents.ts";
import { valueAtPrices } from "./value-at-prices.ts";

export interface NavSeriesInput {
  fills: readonly LedgerFill[];
  /** The splits the owner confirmed. */
  splits: readonly LedgerSplit[];
  /** Splits of the data on held shares that wait for the owner's confirmation. */
  waitingSplits?: readonly LedgerSplit[];
  /** The spin-offs the owner recorded. */
  spinOffs: readonly LedgerSpinOff[];
  cashEntries: readonly LedgerCashEntry[];
  /** The held stocks and the benchmark, as traded on each date, oldest first. */
  bars: BarsBySymbol;
  /** The starting cash, which the benchmark starts from. */
  startUsd: number;
  from: string;
  to: string;
}

export interface NavPoint {
  date: string;
  nav: number;
  cash: number;
  /** The starting cash, as the S&P 500 grew it from the first date. */
  benchmark: number;
}

/**
 * The NAV in USD at the close of each session from `from` through `to`,
 * with the lots of each date at the prices of that date. A session is a
 * date with a bar of the benchmark. A position with no close yet counts at
 * its cost.
 */
export function navSeries({
  fills,
  splits,
  waitingSplits = [],
  spinOffs,
  cashEntries,
  bars,
  startUsd,
  from,
  to,
}: NavSeriesInput): NavPoint[] {
  const indexBars = (bars.get(BENCHMARK_SYMBOL) ?? []).filter(
    (bar) => bar.date >= from && bar.date <= to,
  );
  const closeOn = (symbol: string, date: string) => {
    const bar = lastOnOrBefore(bars.get(symbol) ?? [], date);
    return bar && { price: bar.close, date: bar.date };
  };

  const points: NavPoint[] = [];
  for (const { date, close } of indexBars) {
    const valued = valueAtPrices(
      derivePortfolio({ fills, splits, spinOffs, cashEntries, asOf: date }),
      (symbol) => closeOn(symbol, date),
      { confirmed: splits, waiting: waitingSplits },
    );
    points.push({
      date,
      nav: valued.nav,
      cash: valued.cash,
      benchmark: roundCents((startUsd * close) / indexBars[0].close),
    });
  }
  return points;
}
