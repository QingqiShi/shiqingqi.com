import "server-only";
import { desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import {
  agentTotals,
  loadSessionExpenses,
} from "../team-expenses/load-session-expenses.ts";

/** Each agent's expenses in USD, by agent id: in the latest team session, and in every team session. */
export interface ExpensesByAgent {
  latestTeamSession: Record<string, number>;
  toDate: Record<string, number>;
}

export async function loadExpensesByAgent(
  db: FundDb,
): Promise<ExpensesByAgent> {
  const [rows, sessions] = await Promise.all([
    loadSessionExpenses(db),
    db
      .select({ id: teamSessions.id })
      .from(teamSessions)
      .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
      .limit(1),
  ]);
  const latest = sessions.at(0);
  return {
    latestTeamSession: latest === undefined ? {} : agentTotals(rows, latest.id),
    toDate: agentTotals(rows),
  };
}
