import type { PassedStock } from "../views/load-research.ts";

/**
 * What can be said of the stocks that the fund passed on, against the S&P 500
 * since. `n` stocks did what `kind` says; `count` says only how many there
 * are, when no price tells one from the index. "All" needs a price for all.
 */
export interface PassedTally {
  kind: "allBehind" | "allAhead" | "someBehind" | "someAhead" | "count";
  n: number;
}

export function tallyPassed(
  passed: readonly Pick<PassedStock, "aheadPct">[],
): PassedTally {
  const all = passed.length;
  const behind = passed.filter(({ aheadPct }) => (aheadPct ?? 0) < 0).length;
  const ahead = passed.filter(({ aheadPct }) => (aheadPct ?? 0) > 0).length;
  if (behind + ahead === 0) return { kind: "count", n: all };
  if (behind === all) return { kind: "allBehind", n: all };
  if (ahead === all) return { kind: "allAhead", n: all };
  return behind > 0
    ? { kind: "someBehind", n: behind }
    : { kind: "someAhead", n: ahead };
}
