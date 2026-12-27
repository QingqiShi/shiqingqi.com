import type { EffortLevel } from "@anthropic-ai/claude-agent-sdk";
import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { choiceOf } from "@tuja/agent-harness/value-of";

/** The model families an agent can run on. */
export const AGENT_MODELS = ["haiku", "sonnet", "opus", "fable"] as const;
export type AgentModel = (typeof AGENT_MODELS)[number];

/** The portfolio manager's model, the model of the sub-agents that it starts, and the thinking effort of its agent session when the preset sets one. */
export interface ModelPreset {
  pm: AgentModel;
  /** The model of a sub-agent when neither its definition nor the call names one. */
  subagent: AgentModel;
  /** Every sub-agent runs on `subagent`, also when its definition or a call names another model. */
  forceSubagent?: true;
  effort?: EffortLevel;
}

/** Keeps every agent on Haiku, whatever the user chose in the Agents app. */
export const DEVELOPMENT_PRESET: ModelPreset = {
  pm: "haiku",
  subagent: "haiku",
  forceSubagent: true,
};

export type PresetName = "development" | "live";

/** The preset that `--models` names; `development` when it names none. */
export function presetName(name: string | undefined): PresetName {
  if (name === undefined) return "development";
  if (name === "development" || name === "live") return name;
  throw new Error(`--models takes development or live, not ${name}.`);
}

/**
 * The models of a runner process. A runner process uses `development` unless
 * it is asked for `live` by name: the user decides when the stronger models
 * run. `live` takes the models and efforts that the user chose in the Agents
 * app. There, a call of a sub-agent other than the researcher and the bear
 * case can still name any model for that sub-agent.
 */
export function modelPreset(
  name: PresetName,
  values: HarnessValues,
): ModelPreset {
  if (name === "development") return DEVELOPMENT_PRESET;
  return {
    pm: choiceOf(values, harnessKeys.model, AGENT_MODELS),
    subagent: "opus",
    effort: choiceOf(values, harnessKeys.effort, CLAUDE_OPTIONS.efforts),
  };
}
