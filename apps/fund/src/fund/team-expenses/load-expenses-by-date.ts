import { and, asc, between, eq, sum } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { teamExpenses } from "./team-expenses-schema.ts";

export interface DatedExpense {
  date: string;
  amountUsd: number;
}

/**
 * The team's expenses by date, oldest first: one row per date, so that a
 * page that polls reads little. The former team's are left out, because
 * they are not the fund's costs. With `range`, only the dates from `from`
 * through `through`.
 */
export async function loadExpensesByDate(
  db: FundDb,
  range?: { from: string; through: string },
): Promise<DatedExpense[]> {
  const rows = await db
    .select({ date: teamExpenses.date, amountUsd: sum(teamExpenses.amountUsd) })
    .from(teamExpenses)
    .innerJoin(teamSessions, eq(teamSessions.id, teamExpenses.teamSessionId))
    .where(
      and(
        eq(teamSessions.archived, false),
        range === undefined
          ? undefined
          : between(teamExpenses.date, range.from, range.through),
      ),
    )
    .groupBy(teamExpenses.date)
    .orderBy(asc(teamExpenses.date));
  return rows.map((row) => ({
    date: row.date,
    amountUsd: Number(row.amountUsd ?? 0),
  }));
}

/** The team's expenses up to the end of `date`, in USD. */
export function expensesThrough(
  byDate: readonly DatedExpense[],
  date: string,
): number {
  return roundCents(
    byDate
      .filter((expense) => expense.date <= date)
      .reduce((total, expense) => total + expense.amountUsd, 0),
  );
}

export async function loadExpensesThrough(
  db: FundDb,
  date: string,
): Promise<number> {
  return expensesThrough(await loadExpensesByDate(db), date);
}
