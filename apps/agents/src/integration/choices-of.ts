import type { AgentHarness, HarnessChoice } from "@tuja/agent-harness/types";

/** The settings with a list of options of an agent and its sub-agents. */
export function choicesOf({
  model,
  effort,
  subagents,
}: Pick<AgentHarness, "model" | "effort" | "subagents">): HarnessChoice[] {
  return [
    model,
    effort,
    ...subagents.flatMap((each) => [each.model, each.effort]),
  ].filter((choice) => choice !== undefined);
}
