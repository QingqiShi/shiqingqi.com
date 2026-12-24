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
