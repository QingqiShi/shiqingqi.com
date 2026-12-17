import { roundTenth } from "../decisions/annualised-return-pct.ts";
import { addDays, daysBetween } from "../ledger/add-days.ts";
import { roundCents } from "../ledger/round-cents.ts";
import type { DatedExpense } from "../team-expenses/load-expenses-by-date.ts";

/** The team's expenses dated from the fund's start: none before it. */
export interface Spending {
  thisMonthUsd: number;
  last30DaysUsd: number;
  /** The days that `last30DaysUsd` counts, today included: 30, or the days since the start while the fund is younger; 0 before the start. */
  daysCounted: number;
  /** The yearly return that pays for `last30DaysUsd` at the rate of `daysCounted`, as a share of the net value; null before the start. */
  yearlyReturnToCoverPct: number | null;
}

function windowStarts(today: string) {
  return {
    monthStart: `${today.slice(0, 7)}-01`,
    thirtyDaysStart: addDays(today, -29),
  };
}

/** The first day whose expenses `spendingOf` reads on `today`. */
export function spendingFrom(today: string): string {
  const { monthStart, thirtyDaysStart } = windowStarts(today);
  return monthStart < thirtyDaysStart ? monthStart : thirtyDaysStart;
}

/**
 * The team's spending this month and over the last 30 days through `today`,
 * from `expenses`, which hold no expense before the fund's start. While the
 * fund is younger than 30 days, the yearly rate is taken over the days since
 * its start, the days its expenses could fall on.
 */
export function spendingOf(
  expenses: readonly DatedExpense[],
  {
    startedOn,
    today,
    netValue,
  }: { startedOn: string | null; today: string; netValue: number | null },
): Spending {
  const { monthStart, thirtyDaysStart } = windowStarts(today);
  const spentSince = (from: string) =>
    roundCents(
      expenses
        .filter((expense) => expense.date >= from && expense.date <= today)
        .reduce((total, expense) => total + expense.amountUsd, 0),
    );
  const last30DaysUsd = spentSince(thirtyDaysStart);
  const countedFrom =
    startedOn !== null && startedOn > thirtyDaysStart
      ? startedOn
      : thirtyDaysStart;
  const daysCounted =
    startedOn === null ? 0 : Math.max(0, daysBetween(countedFrom, today) + 1);
  return {
    thisMonthUsd: spentSince(monthStart),
    last30DaysUsd,
    daysCounted,
    yearlyReturnToCoverPct:
      netValue === null || netValue <= 0 || daysCounted === 0
        ? null
        : roundTenth(((last30DaysUsd * 365) / daysCounted / netValue) * 100),
  };
}
