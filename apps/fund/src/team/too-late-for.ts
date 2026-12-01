import { exchangeDate } from "#src/fund/market/exchange-date.ts";

const NEW_YORK = "America/New_York";
/** Regular trading starts at 09:30 in New York, on a short day too. */
const OPEN_MINUTES = 9 * 60 + 30;

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: NEW_YORK,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function newYorkMinutes(instant: Date): number {
  const parts = clock.formatToParts(instant);
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value);
  return part("hour") * 60 + part("minute");
}

/**
 * Why a start that nobody watches is too late for the day of `date` at
 * `now`, or null when it is in time: the date is today in New York and
 * the market has not opened.
 */
export function tooLateFor(date: string, now: Date): string | null {
  const today = exchangeDate(now, NEW_YORK);
  if (today !== date) return `it is ${today} in New York`;
  if (newYorkMinutes(now) >= OPEN_MINUTES) return "the market has opened";
  return null;
}

/** True when `now`, on this computer's clock, is before `time` (`HH:MM`). */
export function beforeLocalTime(time: string, now: Date): boolean {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) throw new Error(`Give the time as HH:MM, not ${time}`);
  return (
    now.getHours() * 60 + now.getMinutes() <
    Number(match[1]) * 60 + Number(match[2])
  );
}
