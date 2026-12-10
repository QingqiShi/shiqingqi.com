import "server-only";
import type { DateLocale, DatePart } from "./write-date.ts";

/** A Sunday at 05:06, whose day, hour and minute have one digit each. Where the locale writes one of them with two digits, it is padded. */
const SAMPLE = new Date("2026-01-04T05:06:00Z");
const MONTHS = Array.from(
  { length: 12 },
  (_, index) => new Date(Date.UTC(2026, index, 4)),
);
const WEEKDAYS = Array.from(
  { length: 7 },
  (_, index) => new Date(Date.UTC(2026, 0, 4 + index)),
);

const CLOCK = {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
} satisfies Intl.DateTimeFormatOptions;

function partsOf(tag: string, options: Intl.DateTimeFormatOptions): DatePart[] {
  const format = new Intl.DateTimeFormat(tag, { ...options, timeZone: "UTC" });
  const namesOf = (field: "month" | "weekday", dates: Date[]) =>
    dates.map(
      (date) =>
        format.formatToParts(date).find(({ type }) => type === field)?.value ??
        "",
    );
  return format.formatToParts(SAMPLE).map(({ type, value }): DatePart => {
    switch (type) {
      case "month":
        return { field: type, names: namesOf(type, MONTHS) };
      case "weekday":
        return { field: type, names: namesOf(type, WEEKDAYS) };
      case "year":
      case "day":
      case "hour":
      case "minute":
        return { field: type, digits: value.length };
      default:
        return value;
    }
  });
}

/** How the server's Intl writes dates in the locale `tag`, as data. */
export function makeDateLocale(tag: string): DateLocale {
  /*
   * Chinese uses the short weekday (周一) in all dates, because the long form
   * (星期一) next to it in a list looks like a different format.
   */
  const weekday = tag.startsWith("zh") ? "short" : "long";
  return {
    tag,
    styles: {
      day: partsOf(tag, { weekday, month: "long", day: "numeric" }),
      listDay: partsOf(tag, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      shortDate: partsOf(tag, { month: "short", day: "numeric" }),
      month: partsOf(tag, { year: "numeric", month: "long" }),
      weekday: partsOf(tag, { weekday }),
      time: partsOf(tag, CLOCK),
      dateTime: partsOf(tag, { month: "short", day: "numeric", ...CLOCK }),
    },
  };
}
