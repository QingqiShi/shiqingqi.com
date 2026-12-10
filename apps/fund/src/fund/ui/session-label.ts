import type { SupportedLocale } from "@tuja/i18n/types";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { displayDate } from "./display-date.ts";

const times = new Map<SupportedLocale, Intl.DateTimeFormat>();

/** The New York time of an instant, `HH:MM`. */
export function displayTime(at: Date, locale: SupportedLocale): string {
  let format = times.get(locale);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: MARKET_TIME_ZONE,
    });
    times.set(locale, format);
  }
  return format.format(at);
}

/** The New York date on which a session began. */
export function sessionDate(session: { openedAt: Date }): string {
  return exchangeDate(session.openedAt, MARKET_TIME_ZONE);
}

/**
 * A session named by when it began, New York date and time:
 * `11月27日周五 美东时间 08:00`, `Fri 27 Nov, 08:00 ET`.
 */
export function sessionLabel(
  session: { openedAt: Date },
  locale: SupportedLocale,
  style: "weekday" | "dayYear" = "weekday",
): string {
  const day = displayDate(sessionDate(session), locale, style);
  const time = displayTime(session.openedAt, locale);
  return locale === "zh" ? `${day} 美东时间 ${time}` : `${day}, ${time} ET`;
}
