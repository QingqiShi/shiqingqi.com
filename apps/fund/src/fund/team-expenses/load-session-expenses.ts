import { gte, sum } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamExpenses } from "./team-expenses-schema.ts";

export interface SessionExpense {
  teamSessionId: string;
  agentId: string;
  amountUsd: number;
}

/** The team's expenses of each agent in each team session; with `from`, only those dated on or after it. */
export async function loadSessionExpenses(
  db: FundDb,
  { from }: { from?: string } = {},
): Promise<SessionExpense[]> {
  const rows = await db
    .select({
      teamSessionId: teamExpenses.teamSessionId,
      agentId: teamExpenses.agentId,
      amountUsd: sum(teamExpenses.amountUsd),
    })
    .from(teamExpenses)
    .where(from === undefined ? undefined : gte(teamExpenses.date, from))
    .groupBy(teamExpenses.teamSessionId, teamExpenses.agentId);
  return rows.map((row) => ({ ...row, amountUsd: Number(row.amountUsd ?? 0) }));
}

/** Each agent's expenses by agent id: in one team session, or in all of them when `teamSessionId` is undefined. */
export function agentTotals(
  rows: readonly SessionExpense[],
  teamSessionId?: string,
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const row of rows) {
    if (teamSessionId !== undefined && row.teamSessionId !== teamSessionId) {
      continue;
    }
    totals[row.agentId] = (totals[row.agentId] ?? 0) + row.amountUsd;
  }
  return totals;
}
