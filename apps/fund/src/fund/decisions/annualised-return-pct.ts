import { parseDay } from "../ledger/add-days.ts";

const DAY_MS = 86_400_000;

/**
 * The yearly rate, in percent, that takes `from` to `to` over the calendar
 * days from `fromDate` to `toDate`, compounded once a year. Null when
 * `toDate` is not after `fromDate`, because no rate covers no time.
 */
export function annualisedReturnPct(
  from: number,
  to: number,
  fromDate: string,
  toDate: string,
): number | null {
  const days = (parseDay(toDate) - parseDay(fromDate)) / DAY_MS;
  if (days <= 0 || from <= 0) return null;
  return roundTenth(((to / from) ** (365 / days) - 1) * 100);
}

/** The change from `from` to `to`, in percent, to one decimal; null when either is missing. */
export function changePct(
  from: number | null | undefined,
  to: number | null | undefined,
): number | null {
  if (from == null || to == null || from <= 0) return null;
  return roundTenth((to / from - 1) * 100);
}

/** How far a return is ahead of the S&P 500's over the same days, in percentage points, to one decimal; null when either is missing. */
export function aheadPct(
  returnPct: number | null,
  sp500Pct: number | null,
): number | null {
  return returnPct === null || sp500Pct === null
    ? null
    : roundTenth(returnPct - sp500Pct);
}

export function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}
