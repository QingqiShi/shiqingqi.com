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
 * A calendar date, `YYYY-MM-DD`, written for people in `locale`. Intl does not
 * write it, because browser engines put other spaces and other short months in
 * the same date than Node, and text that differs from the server's fails
 * hydration.
 */
export function displayDate(
  date: string,
  locale: SupportedLocale,
  style: keyof DateTexts = "day",
): string {
  const at = new Date(`${date}T00:00:00Z`);
  return (locale === "zh" ? zhTexts(at) : enTexts(at))[style];
}
