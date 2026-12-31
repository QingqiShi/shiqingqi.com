import { randomUUID } from "node:crypto";
import { agentDefinition } from "@tuja/agent-harness/agent-definition";
import { registeredAgents } from "../../integration/registered-agents.ts";
import { changeProject } from "../../projects/in-project.ts";
import { projects } from "../../projects/projects-schema.ts";
import { users } from "../auth-schema.ts";
import type { AgentsDb } from "../types.ts";
import { SAMPLE_AGENTS, SAMPLE_APP } from "./sample-agents.ts";

/** The user that `agents:session` signs in as on a fresh local database. */
export const DEV_USER_EMAIL = "user@agents.localhost";

/** Adds the dev user, with the sample agents, when the database has no user yet. True when it added one. */
export async function seedDevUser(db: AgentsDb): Promise<boolean> {
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  if (existing.length > 0) return false;
  const projectId = randomUUID();
  await db.insert(projects).values({ id: projectId });
  await changeProject(db, projectId, async (scope) => {
    for (const [id, definition] of Object.entries(SAMPLE_AGENTS)) {
      const result = await registeredAgents.register(
        scope,
        SAMPLE_APP,
        id,
        agentDefinition.parse(definition),
      );
      if (result !== "registered") throw new Error(`${id}: ${result}`);
    }
  });
  await db
    .insert(users)
    .values({ id: randomUUID(), email: DEV_USER_EMAIL, projectId });
  return true;
}
