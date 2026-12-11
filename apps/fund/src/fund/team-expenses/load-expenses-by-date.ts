import { asc, sum } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { teamExpenses } from "./team-expenses-schema.ts";

export interface DatedExpense {
  date: string;
  amountUsd: number;
}

/** The team's expenses by date, oldest first: one row per date, so that a page that polls reads little. */
export async function loadExpensesByDate(db: FundDb): Promise<DatedExpense[]> {
  const rows = await db
    .select({ date: teamExpenses.date, amountUsd: sum(teamExpenses.amountUsd) })
    .from(teamExpenses)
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
