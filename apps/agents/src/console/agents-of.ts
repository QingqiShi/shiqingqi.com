import type { AgentHarness } from "@tuja/agent-harness/types";
import "server-only";
import harnesses from "#src/_generated/harnesses.json";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";
import type { ProjectScope } from "#src/projects/in-project.ts";

/** The agents of this repository, as the code of their apps defines them. `codegen:harnesses` collects them. */
const FIRST_PARTY_AGENTS: readonly AgentHarness[] = harnesses;

export function isFirstPartyAgent(id: string): boolean {
  return FIRST_PARTY_AGENTS.some((agent) => agent.id === id);
}

/** Every agent of the project, in the order in which the console lists them. */
export async function agentsOf(scope: ProjectScope): Promise<AgentHarness[]> {
  const registered = await registeredAgents.list(scope);
  return scope.projectId === FIRST_PARTY_PROJECT_ID
    ? [...FIRST_PARTY_AGENTS, ...registered]
    : registered;
}
