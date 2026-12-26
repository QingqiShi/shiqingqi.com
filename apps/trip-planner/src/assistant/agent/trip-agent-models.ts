import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { choiceOf } from "@tuja/agent-harness/value-of";
import { claudeModelId } from "@tuja/server-clients/claude-model-id";

/** The ids of the assistant's sub-agents, which are also the names of the tools that start them. */
export const RESEARCH_AGENT = "research";
export const READING_AGENT = "reading_agent";

/** The models that a turn calls, and the effort of the assistant's. */
export function tripAgentModels(values: HarnessValues) {
  const model = (key: string) =>
    claudeModelId(choiceOf(values, key, CLAUDE_OPTIONS.models));
  return {
    assistant: model(harnessKeys.model),
    effort: choiceOf(values, harnessKeys.effort, CLAUDE_OPTIONS.efforts),
    research: model(harnessKeys.subagentModel(RESEARCH_AGENT)),
    reading: model(harnessKeys.subagentModel(READING_AGENT)),
  };
}

export type TripAgentModels = ReturnType<typeof tripAgentModels>;
