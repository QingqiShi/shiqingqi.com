import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { exchangeDate } from "./exchange-date.ts";
import { isTradingDay } from "./is-trading-day.ts";
import { marketClosed } from "./market-closed.ts";
import type { LiveQuote, QuotePrice } from "./types.ts";

/** 13:00 in New York, when a half-day regular session closes: no regular session ends before it. */
const EARLIEST_CLOSE_MINUTES = 13 * 60;

const clockFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: MARKET_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function minutesOfDay(now: Date): number {
  const parts = clockFormat.formatToParts(now);
  const part = (type: "hour" | "minute") =>
    Number(parts.find((p) => p.type === type)?.value);
  return part("hour") * 60 + part("minute");
}

/**
 * True when today's regular session is over at `now`. When the quote has a
 * market state, the state decides, because it knows about a half-day's
 * early close; but the session never counts as over before 13:00. When the
 * quote has no state, the clock decides (16:00).
 */
export function regularSessionEnded(quote: LiveQuote, now: Date): boolean {
  if (quote.marketState === null) {
    return marketClosed(exchangeDate(now, MARKET_TIME_ZONE), now);
  }
  return (
    (quote.marketState === "post" || quote.marketState === "closed") &&
    minutesOfDay(now) >= EARLIEST_CLOSE_MINUTES
  );
}

/**
 * What `quote` writes into today's row at `now`, or null. It is null
 * unless today is a trading day. Once the regular session is over, the
 * price of today's last regular trade is the final close. Before that, that
 * price is a provisional close, or when there is none, the price of today's
 * last pre-market trade. A stock that has not traded today gives null, and
 * a post-market price is never used.
 */
export function liveClose(
  quote: LiveQuote,
  now: Date,
): { date: string; close: number; provisional: boolean } | null {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  if (!isTradingDay(today)) return null;
  const ofToday = (price: QuotePrice | null) =>
    price !== null &&
    exchangeDate(new Date(price.time), MARKET_TIME_ZONE) === today
      ? price.price
      : null;
  const regular = ofToday(quote.regular);
  if (regular !== null) {
    return {
      date: today,
      close: regular,
      provisional: !regularSessionEnded(quote, now),
    };
  }
  const pre = ofToday(quote.pre);
  return pre === null ? null : { date: today, close: pre, provisional: true };
}
