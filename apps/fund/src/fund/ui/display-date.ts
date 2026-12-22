import type { SupportedLocale } from "@tuja/i18n/types";

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
const SHORT_MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sept Oct Nov Dec".split(
  " ",
);
const WEEKDAYS =
  "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const SHORT_WEEKDAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" ");
const ZH_WEEKDAYS = "日 一 二 三 四 五 六".split(" ");

interface DateTexts {
  /** 23 Nov · 11月23日 */
  day: string;
  /** Mon 23 Nov · 11月23日周一 */
  weekday: string;
  /** 23 Nov 2026 · 2026年11月23日 */
  dayYear: string;
  /** Monday, 23 November 2026 · 2026年11月23日星期一 */
  long: string;
}

function enTexts(at: Date): DateTexts {
  const year = String(at.getUTCFullYear());
  const day = String(at.getUTCDate());
  const short = `${day} ${SHORT_MONTHS[at.getUTCMonth()]}`;
  return {
    day: short,
    weekday: `${SHORT_WEEKDAYS[at.getUTCDay()]} ${short}`,
    dayYear: `${short} ${year}`,
    long: `${WEEKDAYS[at.getUTCDay()]}, ${day} ${MONTHS[at.getUTCMonth()]} ${year}`,
  };
}

function zhTexts(at: Date): DateTexts {
  const day = `${String(at.getUTCMonth() + 1)}月${String(at.getUTCDate())}日`;
  const dayYear = `${String(at.getUTCFullYear())}年${day}`;
  const weekday = ZH_WEEKDAYS[at.getUTCDay()];
  return {
    day,
    weekday: `${day}周${weekday}`,
    dayYear,
    long: `${dayYear}星期${weekday}`,
  };
}

/**
 * A calendar date, `YYYY-MM-DD`, written for readers of `locale`. It does not
 * use Intl, because a browser engine can write the same date with other spaces
 * and other short month names than Node does, and hydration fails when the
 * browser's text differs from the server's.
 */
export function displayDate(
  date: string,
  locale: SupportedLocale,
  style: keyof DateTexts = "day",
): string {
  const at = new Date(`${date}T00:00:00Z`);
  return (locale === "zh" ? zhTexts(at) : enTexts(at))[style];
}

/**
 * A calendar date written in `style`, or with its year instead when that is not
 * the year of `today`. The caller passes `today` (a New York date from the
 * server) rather than this reading the clock, so that the server and the
 * browser write the same text.
 */
export function displayDateInYear(
  date: string,
  locale: SupportedLocale,
  today: string,
  style: "day" | "weekday" = "day",
): string {
  return displayDate(
    date,
    locale,
    date.slice(0, 4) === today.slice(0, 4) ? style : "dayYear",
  );
}

/** Whether `date` is a year or more after `today`, so that its month and day alone name an earlier date. */
export function isYearAway(date: string, today: string): boolean {
  const year = String(Number(today.slice(0, 4)) + 1);
  return date >= `${year}${today.slice(4)}`;
}

/** The parts of a date, for a drawing of a calendar: `Feb`, `5` and `Fri` · `2月`, `5` and `周五`. */
export function dateParts(
  date: string,
  locale: SupportedLocale,
): { month: string; day: string; weekday: string } {
  const at = new Date(`${date}T00:00:00Z`);
  const month = at.getUTCMonth();
  return {
    month: locale === "zh" ? `${String(month + 1)}月` : SHORT_MONTHS[month],
    day: String(at.getUTCDate()),
    weekday:
      locale === "zh"
        ? `周${ZH_WEEKDAYS[at.getUTCDay()]}`
        : SHORT_WEEKDAYS[at.getUTCDay()],
  };
}
