import { and, asc, gte, lte, sum } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { chargedUsd } from "./charged-usd.ts";
import { teamExpenses } from "./team-expenses-schema.ts";

export interface DatedExpense {
  date: string;
  amountUsd: number;
}

/**
 * The team's expenses by date, oldest first, from `from` and through
 * `through` when it is given: one row per date, so that a page that polls
 * reads little. Only the expenses dated on or after the fund's start are
 * the fund's costs, so pass its date or a later one as `from`.
 */
export async function loadExpensesByDate(
  db: FundDb,
  { from, through }: { from: string; through?: string },
): Promise<DatedExpense[]> {
  const rows = await db
    .select({
      date: teamExpenses.date,
      listPriceUsd: sum(teamExpenses.amountUsd),
    })
    .from(teamExpenses)
    .where(
      and(
        gte(teamExpenses.date, from),
        through === undefined ? undefined : lte(teamExpenses.date, through),
      ),
    )
    .groupBy(teamExpenses.date)
    .orderBy(asc(teamExpenses.date));
  return rows.map((row) => ({
    date: row.date,
    amountUsd: chargedUsd(Number(row.listPriceUsd ?? 0)),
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

/** The fund's costs from the team's expenses, from the fund's start (`startedOn`) through `date`; zero before the start. */
export async function loadExpensesThrough(
  db: FundDb,
  { startedOn, date }: { startedOn: string | null; date: string },
): Promise<number> {
  return startedOn === null
    ? 0
    : expensesThrough(await loadExpensesByDate(db, { from: startedOn }), date);
}
