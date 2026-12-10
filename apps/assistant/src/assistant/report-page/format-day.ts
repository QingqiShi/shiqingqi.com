import {
  formatLocalTime,
  localTimeAt,
  parseLocalTime,
} from "../calendar/ics/instant-of.ts";
import { keepTogether } from "../shell/keep-together.ts";
import {
  type DateLocale,
  type DateStyle,
  writeDate,
} from "../shell/write-date.ts";

/** A `YYYY-MM-DD` as the date it names, at noon UTC, so that formatting it in UTC never changes the day. */
export function dateOfLocalDate(localDate: string): Date {
  return new Date(`${localDate.slice(0, 10)}T12:00:00Z`);
}

function writeLocalDate(
  localDate: string,
  style: DateStyle,
  locale: DateLocale,
): string {
  return keepTogether(writeDate(parseLocalTime(localDate), style, locale));
}

/** The day of a report, such as "Monday, 2 November". */
export function formatDay(localDate: string, locale: DateLocale): string {
  return writeLocalDate(localDate, "day", locale);
}

/** The day of a report in the list, such as "Mon, 2 Nov". */
export function formatListDay(localDate: string, locale: DateLocale): string {
  return writeLocalDate(localDate, "listDay", locale);
}

/** A short date such as "4 Nov", for a due date. */
export function formatShortDate(localDate: string, locale: DateLocale): string {
  return writeLocalDate(localDate, "shortDate", locale);
}

/** The month of a `YYYY-MM`, such as "November 2026". */
export function formatMonth(month: string, locale: DateLocale): string {
  return writeLocalDate(`${month}-01`, "month", locale);
}

/** The weekday of a `YYYY-MM-DD`, such as "Sunday". */
export function formatWeekday(localDate: string, locale: DateLocale): string {
  return writeLocalDate(localDate, "weekday", locale);
}

/** A time in the user's zone: "15:00" today, else "4 Nov, 15:00". */
export function formatTimeInZone(
  time: string,
  {
    today,
    locale,
    timeZone,
  }: { today: string; locale: DateLocale; timeZone: string },
): string {
  const local = localTimeAt(Date.parse(time), timeZone);
  const isToday = formatLocalTime(local, false) === today;
  return keepTogether(writeDate(local, isToday ? "time" : "dateTime", locale));
}

/** The time that a to-do holds on the calendar: "15:00–16:00" today, else "4 Nov, 15:00–16:00". */
export function formatTimeBlockTime(
  { start, end }: { start: string; end: string },
  place: { today: string; locale: DateLocale; timeZone: string },
): string {
  const startLocal = localTimeAt(Date.parse(start), place.timeZone);
  const endLocal = localTimeAt(Date.parse(end), place.timeZone);
  const ending =
    formatLocalTime(startLocal, false) === formatLocalTime(endLocal, false)
      ? writeDate(endLocal, "time", place.locale)
      : formatTimeInZone(end, place);
  return keepTogether(`${formatTimeInZone(start, place)}–${ending}`);
}

/** Whole days from one `YYYY-MM-DD` to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (dateOfLocalDate(to).getTime() - dateOfLocalDate(from).getTime()) /
      86_400_000,
  );
}
