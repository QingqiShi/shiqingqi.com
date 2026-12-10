import { addDays, formatDay, parseDay } from "../ledger/add-days.ts";

const SUNDAY = 0;
const MONDAY = 1;
const THURSDAY = 4;
const SATURDAY = 6;

function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function day(year: number, month: number, date: number): string {
  return formatDay(Date.UTC(year, month - 1, date));
}

/** The `nth` `weekday` of the month; a negative `nth` counts from the end. */
function nthWeekday(
  year: number,
  month: number,
  weekday: number,
  nth: number,
): string {
  if (nth > 0) {
    const first = weekdayOf(year, month, 1);
    return day(year, month, 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7);
  }
  const lastDate = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = weekdayOf(year, month, lastDate);
  return day(
    year,
    month,
    lastDate - ((last - weekday + 7) % 7) + (nth + 1) * 7,
  );
}

/** Western Easter Sunday, by the anonymous Gregorian algorithm. */
function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const date = ((h + l - 7 * m + 114) % 31) + 1;
  return day(year, month, date);
}

/** The date on which a fixed-date holiday is observed: the Friday before when it falls on a Saturday, the Monday after when it falls on a Sunday. */
function observed(year: number, month: number, date: number): string | null {
  const weekday = weekdayOf(year, month, date);
  if (weekday === SATURDAY) {
    return month === 1 && date === 1 ? null : day(year, month, date - 1);
  }
  if (weekday === SUNDAY) return day(year, month, date + 1);
  return day(year, month, date);
}

function fullDayHolidays(year: number): Set<string> {
  return new Set(
    [
      observed(year, 1, 1),
      nthWeekday(year, 1, MONDAY, 3),
      nthWeekday(year, 2, MONDAY, 3),
      addDays(easter(year), -2),
      nthWeekday(year, 5, MONDAY, -1),
      year >= 2022 ? observed(year, 6, 19) : null,
      observed(year, 7, 4),
      nthWeekday(year, 9, MONDAY, 1),
      nthWeekday(year, 11, THURSDAY, 4),
      observed(year, 12, 25),
    ].filter((holiday) => holiday !== null),
  );
}

const holidaysByYear = new Map<number, Set<string>>();

/**
 * True when the New York Stock Exchange holds a regular session on the New
 * York calendar date `date`: a weekday that is not a full-day holiday. An
 * early close counts as a full trading day. An unscheduled closure cannot be
 * known in advance, so it counts as a trading day.
 */
export function isTradingDay(date: string): boolean {
  const weekday = new Date(parseDay(date)).getUTCDay();
  if (weekday === SUNDAY || weekday === SATURDAY) return false;
  const year = Number(date.slice(0, 4));
  let holidays = holidaysByYear.get(year);
  if (!holidays) {
    holidays = fullDayHolidays(year);
    holidaysByYear.set(year, holidays);
  }
  return !holidays.has(date);
}
