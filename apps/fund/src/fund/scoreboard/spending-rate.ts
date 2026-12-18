import { roundTenth } from "../decisions/annualised-return-pct.ts";
import { parseDay } from "../ledger/add-days.ts";

const DAY_MS = 86_400_000;

/**
 * The last 30 days' expenses as a yearly rate. They are spread over the
 * days they cover: the last 30, today included, or those from the fund's
 * start when it is more recent, its first day included. `days` is 0 and
 * the yearly return null before the start, and the return is null too when
 * the net value is not above zero.
 */
export function spendingRate({
  spentUsd,
  startedOn,
  today,
  netValue,
}: {
  spentUsd: number;
  startedOn: string | null;
  today: string;
  netValue: number;
}): { days: number; yearlyReturnToCoverPct: number | null } {
  if (startedOn === null) return { days: 0, yearlyReturnToCoverPct: null };
  const sinceStart = (parseDay(today) - parseDay(startedOn)) / DAY_MS + 1;
  const days = Math.max(1, Math.min(30, sinceStart));
  return {
    days,
    yearlyReturnToCoverPct:
      netValue <= 0
        ? null
        : roundTenth(((spentUsd * 365) / days / netValue) * 100),
  };
}
