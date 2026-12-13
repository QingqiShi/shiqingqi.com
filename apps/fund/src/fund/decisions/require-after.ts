import { ServerError, requireDay } from "../server-error.ts";

/** The date, when it is a valid date after `today`. Otherwise it throws, naming the date as `name`. */
export function requireAfter(
  date: string,
  today: string,
  name: string,
): string {
  requireDay(date, name);
  if (date <= today) {
    throw new ServerError(
      400,
      "date_not_after_today",
      `The ${name} must be after today, ${today}, not ${date}.`,
    );
  }
  return date;
}
