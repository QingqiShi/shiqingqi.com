import { and, inArray, isNull, notInArray, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { agents } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import type { Agent } from "../types.ts";

export type RosterAgent = Pick<Agent, "id" | "role" | "name">;

/** Names the server writes as a speaker or an author, so no agent may take them. */
const RESERVED_IDS = new Set(["server", "owner"]);

/**
 * Writes the agents that the runner sends when it opens a team session. An
 * agent is added, and when it already exists its name is updated; a
 * different role for an existing id is an error. An agent that is not in
 * the roster leaves the team: it gets `dismissedAt`, so that a session from
 * then on draws no seat for it. Its row stays, because the message log,
 * files and orders still name it.
 */
export async function upsertRoster(
  db: FundDb,
  roster: readonly RosterAgent[],
  now = new Date(),
): Promise<void> {
  if (roster.length === 0) {
    throw new ServerError(400, "empty_roster", "The roster has no agents.");
  }
  const cleaned = roster.map((agent) => ({
    id: agent.id.trim(),
    role: agent.role.trim(),
    name: agent.name.trim(),
  }));
  const ids = new Set<string>();
  for (const agent of cleaned) {
    if (agent.id === "" || agent.role === "") {
      throw new ServerError(
        400,
        "invalid_roster",
        "Each agent of the roster needs an id and a role.",
      );
    }
    if (RESERVED_IDS.has(agent.id)) {
      throw new ServerError(
        400,
        "invalid_roster",
        `The agent id ${agent.id} is reserved for the server. Give the agent another id.`,
      );
    }
    if (ids.has(agent.id)) {
      throw new ServerError(
        400,
        "invalid_roster",
        `The roster has the agent id ${agent.id} twice. Each agent needs its own id.`,
      );
    }
    ids.add(agent.id);
  }
  const stored = await db
    .select({ id: agents.id, role: agents.role })
    .from(agents)
    .where(inArray(agents.id, [...ids]));
  for (const { id, role } of stored) {
    if (cleaned.find((agent) => agent.id === id)?.role !== role) {
      throw new ServerError(
        400,
        "invalid_roster",
        `The agent id ${id} belongs to an agent with the role ${role}. Give the agent another id.`,
      );
    }
  }
  await db
    .insert(agents)
    .values(
      cleaned.map((agent) => ({ ...agent, createdAt: now, updatedAt: now })),
    )
    .onConflictDoUpdate({
      target: agents.id,
      set: {
        name: sql`excluded.name`,
        updatedAt: sql`excluded.updated_at`,
      },
    });
  await db
    .update(agents)
    .set({ dismissedAt: now, updatedAt: now })
    .where(and(isNull(agents.dismissedAt), notInArray(agents.id, [...ids])));
}
