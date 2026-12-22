import { aheadPct, roundTenth } from "../decisions/annualised-return-pct.ts";

/** How far the fund is ahead of the S&P 500, in percentage points: the difference between the two returns as a page shows them, so that the three figures agree. Null when either is missing. */
export function shownGap(
  returnPct: number | null,
  benchmarkPct: number | null,
): number | null {
  return returnPct === null || benchmarkPct === null
    ? null
    : aheadPct(roundTenth(returnPct), roundTenth(benchmarkPct));
}
