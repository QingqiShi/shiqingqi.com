import type { LocalTime } from "../calendar/ics/instant-of.ts";

export type DateStyle =
  "day" | "listDay" | "shortDate" | "month" | "weekday" | "time" | "dateTime";

/** Fixed text, a name from a list, or a number with at least `digits` digits. */
export type DatePart =
  | string
  | { field: "month" | "weekday"; names: string[] }
  | { field: "year" | "day" | "hour" | "minute"; digits: number };

/**
 * How one locale writes dates. The server makes it from its own Intl and gives
 * it to the client as data, because a browser's Intl can write the same date
 * with other spaces or words, and text that differs from the server's fails
 * hydration.
 */
export interface DateLocale {
  /** Such as `en-GB`. Only a server component gives it to Intl. */
  tag: string;
  styles: Record<DateStyle, DatePart[]>;
}

/** A wall-clock time in a style of the locale. */
export function writeDate(
  local: LocalTime,
  style: DateStyle,
  { styles }: DateLocale,
): string {
  return styles[style]
    .map((part) => {
      if (typeof part === "string") return part;
      switch (part.field) {
        case "month":
          return part.names[local.month - 1];
        case "weekday": {
          const day = Date.UTC(local.year, local.month - 1, local.day);
          return part.names[new Date(day).getUTCDay()];
        }
        default:
          return String(local[part.field]).padStart(part.digits, "0");
      }
    })
    .join("");
}
