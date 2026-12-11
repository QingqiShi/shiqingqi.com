import { roundCents } from "../ledger/round-cents.ts";

export function totalExpenses(byAgent: Record<string, number>): number {
  return roundCents(Object.values(byAgent).reduce((sum, usd) => sum + usd, 0));
}

/** The agent ids of `byAgent`, highest expenses first. */
export function largestFirst(byAgent: Record<string, number>): string[] {
  return Object.keys(byAgent).sort((a, b) => byAgent[b] - byAgent[a]);
}
