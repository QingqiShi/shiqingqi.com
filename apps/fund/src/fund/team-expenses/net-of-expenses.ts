import { roundCents } from "../ledger/round-cents.ts";

/** The fund's net value: its NAV less the team's expenses, which are not in the book's cash. */
export function netOfExpenses(nav: number, teamExpenses: number): number {
  return roundCents(nav - teamExpenses);
}
