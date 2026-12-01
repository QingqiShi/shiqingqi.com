import type { Bar, Dividend, Split } from "../types.ts";
import { exchangeDate } from "./exchange-date.ts";
import type { PriceHistory } from "./types.ts";

export interface EndedSessions {
  bars: Bar[];
  dividends: Omit<Dividend, "symbol">[];
  splits: Omit<Split, "symbol">[];
}

/**
 * The bars of sessions that ended by `now`, the dividends and the splits,
 * keyed by the date at the exchange and with values as the source gave
 * them. The provider's last bar is live while its session runs, so it is
 * left out until the session ends.
 */
export function endedSessions(
  history: PriceHistory,
  { now }: { now: Date },
): EndedSessions {
  const { timeZone, regularSession } = history;
  const sessionDate = exchangeDate(new Date(regularSession.start), timeZone);
  const sessionEnded = now.getTime() >= Date.parse(regularSession.end);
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
    if (date > sessionDate || (date === sessionDate && !sessionEnded)) {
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
