import type { AgentHarness } from "@tuja/agent-harness/types";
import "server-only";
import harnesses from "#src/_generated/harnesses.json";

/** Every agent, as the code of its app defines it. `codegen:harnesses` collects them. */
export const AGENTS: readonly AgentHarness[] = harnesses;
