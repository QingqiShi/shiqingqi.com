import { createHash } from "node:crypto";
import { addDays, parseDay } from "#src/fund/ledger/add-days.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import { marketOpen } from "#src/fund/market/market-open.ts";
import { tradingDayOnOrBefore } from "#src/fund/market/trading-day-on-or-before.ts";
import type {
  LiveQuote,
  MarketProvider,
  RawBar,
} from "#src/fund/market/types.ts";
import { MARKET_TIME_ZONE } from "#src/fund/trading-terms.ts";
import {
  SAMPLE_INSTRUMENTS,
  type SampleInstrument,
} from "./sample-instruments.ts";

const DAY_MS = 86_400_000;
const SESSION_MS = 6.5 * 3_600_000;
const TRADING_DAYS_A_CALENDAR_DAY = 252 / 365;
const WAVE_DAYS = [31, 11, 4.3];

/** A number from -1 to 1 that is always the same for the same `key`. */
function steady(key: string): number {
  const bytes = createHash("sha256").update(key).digest();
  return (bytes.readUInt32BE(0) / 0xffffffff) * 2 - 1;
}

function onCourse(
  course: SampleInstrument["course"],
  daysBefore: number,
): number {
  const later = course.findIndex(([days]) => days <= daysBefore);
  if (later === -1) return course[course.length - 1][1];
  if (later === 0) return course[0][1];
  const [fromDays, from] = course[later - 1];
  const [toDays, to] = course[later];
  return from + ((fromDays - daysBefore) / (fromDays - toDays)) * (to - from);
}

/** The close of `symbol` on `date`: the same on every call, for a date before or after the sample's last session. */
export function sampleClose(
  symbol: string,
  date: string,
  lastSession: string,
): number {
  const { course, sway } = SAMPLE_INSTRUMENTS[symbol];
  const daysAfter =
    ((parseDay(date) - parseDay(lastSession)) / DAY_MS) *
    TRADING_DAYS_A_CALENDAR_DAY;
  const waves = WAVE_DAYS.reduce(
    (sum, days) =>
      sum +
      Math.sin(
        (daysAfter / days) * 2 * Math.PI +
          steady(`${symbol} ${String(days)}`) * Math.PI,
      ),
    0,
  );
  const stray = sway * (waves * 0.6 + steady(`${symbol} ${date}`) * 0.5);
  return Math.round(onCourse(course, -daysAfter) * (1 + stray) * 100) / 100;
}

/**
 * The market of the sample fund. It answers from a formula and asks no
 * network, so the sample shows the same prices on every machine. `real`
 * answers for the symbols that are not the sample's.
 */
export function sampleMarketProvider(
  real: MarketProvider,
  lastSession: string,
): MarketProvider {
  const isSample = (symbol: string) =>
    Object.hasOwn(SAMPLE_INSTRUMENTS, symbol);
  const closeOn = (symbol: string, date: string) =>
    sampleClose(symbol, date, lastSession);
  const openOn = (symbol: string, date: string) =>
    closeOn(symbol, tradingDayOnOrBefore(addDays(date, -1)));

  function quoteOf(symbol: string, now: Date): LiveQuote {
    const today = exchangeDate(now, MARKET_TIME_ZONE);
    const opened = isTradingDay(today) && now >= marketOpen(today);
    const date = opened ? today : tradingDayOnOrBefore(addDays(today, -1));
    const open = marketOpen(date).getTime();
    const time = Math.min(now.getTime(), open + SESSION_MS);
    const passed = (time - open) / SESSION_MS;
    const start = openOn(symbol, date);
    const price = start + (closeOn(symbol, date) - start) * passed;
    return {
      symbol,
      marketState: null,
      pre: null,
      regular: {
        price: Math.round(price * 100) / 100,
        time: new Date(time).toISOString(),
      },
      post: null,
    };
  }

  return {
    source: "sample",
    priceHistory: (symbol, range) => {
      if (!isSample(symbol)) return real.priceHistory(symbol, range);
      const today = exchangeDate(range.to, MARKET_TIME_ZONE);
      const session = tradingDayOnOrBefore(today);
      const bars: RawBar[] = [];
      for (let date = range.from; date <= today; date = addDays(date, 1)) {
        if (!isTradingDay(date)) continue;
        const open = openOn(symbol, date);
        const close = closeOn(symbol, date);
        bars.push({
          time: marketOpen(date).toISOString(),
          open,
          high: Math.max(open, close),
          low: Math.min(open, close),
          close,
          adjClose: close,
          volume: 1_000_000,
        });
      }
      const start = marketOpen(session).getTime();
      return Promise.resolve({
        quoteCurrency: "USD",
        timeZone: MARKET_TIME_ZONE,
        regularSession: {
          start: new Date(start).toISOString(),
          end: new Date(start + SESSION_MS).toISOString(),
        },
        bars,
        dividends: [],
        splits: [],
      });
    },
    profile: (symbol) => {
      if (!isSample(symbol)) return real.profile(symbol);
      const { name, sector, industry } = SAMPLE_INSTRUMENTS[symbol];
      return Promise.resolve({ name, sector, industry });
    },
    latestDividendDates: (symbol) =>
      isSample(symbol)
        ? Promise.resolve(null)
        : real.latestDividendDates(symbol),
    quotes: async (symbols) => {
      const now = new Date();
      const others = symbols.filter((symbol) => !isSample(symbol));
      return [
        ...symbols.filter(isSample).map((symbol) => quoteOf(symbol, now)),
        ...(others.length === 0 ? [] : await real.quotes(others)),
      ];
    },
    screen: () =>
      Promise.resolve({
        sessionDate: null,
        standing: { stocks: [], total: 0 },
        movers: { stocks: [], total: 0 },
      }),
  };
}
