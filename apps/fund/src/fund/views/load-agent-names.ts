import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { agents } from "../fund-schema.ts";

/** The name of each agent of the roster, by agent id. */
export type AgentNames = Record<string, string>;

export async function loadAgentNames(db: FundDb): Promise<AgentNames> {
  const rows = await db
    .select({ id: agents.id, name: agents.name })
    .from(agents);
  return Object.fromEntries(rows.map((row) => [row.id, row.name]));
}
