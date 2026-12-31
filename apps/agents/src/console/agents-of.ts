import type { AgentHarness } from "@tuja/agent-harness/types";
import "server-only";
import harnesses from "#src/_generated/harnesses.json";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";

/** The agents of this repository, as the code of their apps defines them. `codegen:harnesses` collects them. */
const FIRST_PARTY_AGENTS: readonly AgentHarness[] = harnesses;

export function agentsOf(projectId: string): readonly AgentHarness[] {
  return projectId === FIRST_PARTY_PROJECT_ID ? FIRST_PARTY_AGENTS : [];
}
