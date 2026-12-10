import type { Bar, Dividend, Split } from "../types.ts";
import { exchangeDate } from "./exchange-date.ts";
import type { PriceHistory } from "./types.ts";

export interface EndedTradingDays {
  bars: Bar[];
  dividends: Omit<Dividend, "symbol">[];
  splits: Omit<Split, "symbol">[];
}

/**
 * The bars of the trading days that ended by `now`, with the dividends and
 * the splits. Each is dated by its date at the exchange, and the values are
 * as the source gave them. While the market is open, the provider's last
 * bar is still changing, so it is left out until the market closes.
 */
export function endedTradingDays(
  history: PriceHistory,
  { now }: { now: Date },
): EndedTradingDays {
  const { timeZone, regularSession } = history;
  const tradingDay = exchangeDate(new Date(regularSession.start), timeZone);
  const marketClosed = now.getTime() >= Date.parse(regularSession.end);
  const byDate = new Map<string, Bar>();
  for (const {
    time,
    open,
    high,
    low,
    close,
    adjClose,
    volume,
  } of history.bars) {
    if (open === null || high === null || low === null || close === null) {
      continue;
    }
    const date = exchangeDate(new Date(time), timeZone);
    if (date > tradingDay || (date === tradingDay && !marketClosed)) {
      continue;
    }
    byDate.set(date, {
      date,
      open,
      high,
      low,
      close,
      adjClose: adjClose ?? close,
      volume: volume ?? 0,
    });
  }
  return {
    bars: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    dividends: history.dividends.map(({ time, amount }) => ({
      exDate: exchangeDate(new Date(time), timeZone),
      amount,
    })),
    splits: history.splits.map(({ time, numerator, denominator }) => ({
      date: exchangeDate(new Date(time), timeZone),
      numerator,
      denominator,
    })),
  };
}
