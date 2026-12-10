import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { agents } from "../fund-schema.ts";
import type { Agent } from "../types.ts";

export type TeamAgentInfo = Pick<Agent, "id" | "role" | "name" | "brief">;

/**
 * The team now: every agent that is not dismissed, oldest first; and the
 * analysts who were dismissed, whose names the message log still needs.
 */
export async function loadTeam(db: FundDb): Promise<{
  team: TeamAgentInfo[];
  formerAnalysts: Pick<Agent, "id" | "name">[];
}> {
  const rows = await db
    .select()
    .from(agents)
    .orderBy(asc(agents.createdAt), asc(agents.id));
  return {
    team: rows
      .filter((agent) => agent.dismissedAt === null)
      .map(({ id, role, name, brief }) => ({ id, role, name, brief })),
    formerAnalysts: rows
      .filter((agent) => agent.dismissedAt !== null)
      .map(({ id, name }) => ({ id, name })),
  };
}

/** What an agent is told of a colleague who was dismissed, when it addresses them. */
export function noLongerWithFund(name: string): string {
  return `The ${name} is no longer with the fund.`;
}
