import type { Close } from "../types.ts";
import { lastOnOrBefore } from "./last-on-or-before.ts";
import { roundCents } from "./round-cents.ts";

/** The benchmark's shadow account (`shadowAccount`) valued at its last close on or before `date`; null when it has no shares or no close. */
export function benchmarkValueOn(
  shares: number | null,
  bars: readonly Close[],
  date: string,
): number | null {
  if (shares === null) return null;
  const bar = lastOnOrBefore(bars, date);
  return bar === undefined ? null : roundCents(shares * bar.close);
}
