import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { exchangeDate } from "./exchange-date.ts";
import { isTradingDay } from "./is-trading-day.ts";
import type { LiveQuote } from "./types.ts";

/** Which prices are the latest at the exchange: the pre-market's, the regular session's, or, at every other time, those of the last trading day and its post-market. */
export type MarketPhase = "pre" | "regular" | "post";

const PRE_OPEN = 4 * 60;
const OPEN = 9 * 60 + 30;
const CLOSE = 16 * 60;

const clockFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: MARKET_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function phaseByClock(now: Date): MarketPhase {
  if (!isTradingDay(exchangeDate(now, MARKET_TIME_ZONE))) return "post";
  const parts = clockFormat.formatToParts(now);
  const part = (type: "hour" | "minute") =>
    Number(parts.find((p) => p.type === type)?.value);
  const minutes = part("hour") * 60 + part("minute");
  if (minutes >= PRE_OPEN && minutes < OPEN) return "pre";
  if (minutes >= OPEN && minutes < CLOSE) return "regular";
  return "post";
}

/** The phase of the market at `now`. It follows the market state of the quotes, which knows a half-day's early close. With no state, it follows the clock: pre-market from 04:00 to 09:30 New York time on a trading day, then the regular session until 16:00. */
export function marketPhase(
  quotes: readonly LiveQuote[],
  now: Date,
): MarketPhase {
  const state = quotes.find((quote) => quote.marketState !== null)?.marketState;
  if (state === undefined || state === null) return phaseByClock(now);
  return state === "pre" || state === "regular" ? state : "post";
}
