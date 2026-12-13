import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type { ClosesBySymbol } from "../types.ts";
import { benchmarkValueOn } from "./benchmark-value-on.ts";
import { derivePortfolio } from "./derive-portfolio.ts";
import { lastOnOrBefore } from "./last-on-or-before.ts";
import type {
  LedgerCashEntry,
  LedgerFill,
  LedgerSpinOff,
  LedgerSplit,
} from "./replay-ledger.ts";
import { shadowAccount, type DepositShares } from "./shadow-account.ts";
import { valueAtPrices } from "./value-at-prices.ts";

export interface NavSeriesInput {
  fills: readonly LedgerFill[];
  /** The splits the user confirmed. */
  splits: readonly LedgerSplit[];
  /** Unconfirmed splits of the data on held shares. */
  unconfirmedSplits?: readonly LedgerSplit[];
  /** The spin-offs the user recorded. */
  spinOffs: readonly LedgerSpinOff[];
  cashEntries: readonly LedgerCashEntry[];
  /** The money put in, each deposit with the benchmark shares it bought (`shadowAccount`); the fund's record gives them (`fundRecord`). */
  deposits: readonly (LedgerCashEntry & DepositShares)[];
  /** The closes of the held stocks and the benchmark, as traded on each date, oldest first. */
  bars: ClosesBySymbol;
  from: string;
  to: string;
}

export interface NavPoint {
  date: string;
  nav: number;
  cash: number;
  /** The money put in by the date: the sum of `deposits` up to it, a withdrawal counting as negative. */
  invested: number;
  /** The benchmark's shadow account at the date's close (`shadowAccount`); null when a deposit by then has no shares recorded. */
  benchmark: number | null;
}

/**
 * The NAV in USD at the close of each trading day from `from` through `to`,
 * with the benchmark's shadow account at the same close. The lots of each
 * date are valued at the prices of that date. A trading day is a date that
 * has a bar of the benchmark. A position with no close yet counts at its
 * cost.
 */
export function navSeries({
  fills,
  splits,
  unconfirmedSplits = [],
  spinOffs,
  cashEntries,
  deposits,
  bars,
  from,
  to,
}: NavSeriesInput): NavPoint[] {
  const benchmarkBars = bars.get(BENCHMARK_SYMBOL) ?? [];
  const indexBars = benchmarkBars.filter(
    (bar) => bar.date >= from && bar.date <= to,
  );
  const closeOn = (symbol: string, date: string) => {
    const bar = lastOnOrBefore(bars.get(symbol) ?? [], date);
    return bar && { price: bar.close, date: bar.date };
  };

  const points: NavPoint[] = [];
  for (const { date } of indexBars) {
    const valued = valueAtPrices(
      derivePortfolio({ fills, splits, spinOffs, cashEntries, asOf: date }),
      (symbol) => closeOn(symbol, date),
      { confirmed: splits, unconfirmed: unconfirmedSplits },
    );
    const { invested, shares } = shadowAccount(deposits, date);
    points.push({
      date,
      nav: valued.nav,
      cash: valued.cash,
      invested,
      benchmark: benchmarkValueOn(shares, benchmarkBars, date),
    });
  }
  return points;
}
