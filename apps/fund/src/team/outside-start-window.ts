import { clock, parseStartTime, START_WEEKDAYS } from "./launchd-plist.ts";

/** How many minutes after its time a start by the scheduled job is still valid. */
const START_WINDOW_MINUTES = 120;

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * Null when `now`, on this computer's clock, is inside the scheduled job's
 * start window: on one of the job's weekdays, from `time` (`HH:MM`) to two
 * hours after it. Otherwise the reason it is outside. launchd also starts a
 * job that the computer slept through, when the computer wakes, at any hour
 * of any day.
 */
export function outsideStartWindow(time: string, now: Date): string | null {
  const at = parseStartTime(time);
  const first = at.hour * 60 + at.minute;
  const last = first + START_WINDOW_MINUTES;
  const from = clock(at);
  const to = clock({ hour: Math.floor(last / 60), minute: last % 60 });
  if (!START_WEEKDAYS.includes(now.getDay())) {
    return `it is ${WEEKDAY_NAMES[now.getDay()]}, and the scheduled start is for Monday to Friday`;
  }
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < first || minutes > last) {
    return `it is ${clock({ hour: now.getHours(), minute: now.getMinutes() })} on this computer, outside ${from} to ${to}`;
  }
  return null;
}

/** `time` (`HH:MM`) on the day of `now`, as an instant on this computer's clock. */
export function dailyStartInstant(time: string, now: Date): Date {
  const at = parseStartTime(time);
  const instant = new Date(now);
  instant.setHours(at.hour, at.minute, 0, 0);
  return instant;
}
