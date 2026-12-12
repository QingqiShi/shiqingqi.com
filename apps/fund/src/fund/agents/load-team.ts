import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { agents } from "../fund-schema.ts";
import type { Agent } from "../types.ts";

export type TeamAgentInfo = Pick<Agent, "id" | "role" | "name" | "brief">;

/**
 * The team now: every agent that is not dismissed, oldest first, plus the
 * agents that left the team, because the message log still needs their
 * names.
 */
export async function loadTeam(db: FundDb): Promise<{
  team: TeamAgentInfo[];
  formerAgents: Pick<Agent, "id" | "name">[];
}> {
  const rows = await db
    .select()
    .from(agents)
    .orderBy(asc(agents.createdAt), asc(agents.id));
  return {
    team: rows
      .filter((agent) => agent.dismissedAt === null)
      .map(({ id, role, name, brief }) => ({ id, role, name, brief })),
    formerAgents: rows
      .filter((agent) => agent.dismissedAt !== null)
      .map(({ id, name }) => ({ id, name })),
  };
}

/** What an agent is told when it addresses a dismissed colleague. */
export function noLongerWithFund(name: string): string {
  return `The ${name} is no longer with the fund.`;
}
