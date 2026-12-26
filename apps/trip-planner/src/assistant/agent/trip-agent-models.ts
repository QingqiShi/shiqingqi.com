import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { editedChoice } from "@tuja/agent-harness/edited-text";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessEdits } from "@tuja/agent-harness/types";
import { claudeModelId } from "@tuja/server-clients/claude-model-id";

/** The ids of the assistant's sub-agents, which are also the names of the tools that start them. */
export const RESEARCH_AGENT = "research";
export const READING_AGENT = "reading_agent";

/** The models in the code, before the user's choice. */
export const TRIP_AGENT_DEFAULTS = {
  assistant: "claude-sonnet-5-6",
  effort: "medium",
  research: "claude-haiku-5-5",
  reading: "claude-haiku-5-5",
} as const;

/** The models that a turn calls. */
export function tripAgentModels(edits: HarnessEdits) {
  const chosen = (key: string, value: (typeof CLAUDE_OPTIONS.models)[number]) =>
    claudeModelId(editedChoice(edits, key, value, CLAUDE_OPTIONS.models));
  const { assistant, effort, research, reading } = TRIP_AGENT_DEFAULTS;
  return {
    assistant: chosen(harnessKeys.model, assistant),
    effort: editedChoice(
      edits,
      harnessKeys.effort,
      effort,
      CLAUDE_OPTIONS.efforts,
    ),
    research: chosen(harnessKeys.subagentModel(RESEARCH_AGENT), research),
    reading: chosen(harnessKeys.subagentModel(READING_AGENT), reading),
  };
}
