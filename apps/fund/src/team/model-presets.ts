import type { EffortLevel } from "@anthropic-ai/claude-agent-sdk";
import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { editedChoice } from "@tuja/agent-harness/edited-text";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessEdits } from "@tuja/agent-harness/types";

/** The model families an agent can run on. */
export const AGENT_MODELS = ["haiku", "sonnet", "opus", "fable"] as const;
export type AgentModel = (typeof AGENT_MODELS)[number];

/** The portfolio manager's model, the model of the sub-agents that it starts, and the thinking effort of its agent session when the preset sets one. */
export interface ModelPreset {
  pm: AgentModel;
  /** The model of the researcher and bear-case sub-agents, and of any other sub-agent when the call names no model. */
  subagent: AgentModel;
  /** Every sub-agent runs on `subagent`, also when a call names another model. */
  forceSubagent?: true;
  effort?: EffortLevel;
  /** The thinking effort of the researcher and bear-case sub-agents. They do not take the portfolio manager's: without this, the Agent SDK picks one. */
  subagentEffort?: EffortLevel;
}

/**
 * The presets. A runner process uses `development` unless it is asked for
 * `live` by name: the user decides when the stronger models run. On `live`,
 * a call of a sub-agent other than the researcher and the bear case can
 * still name any model for that sub-agent.
 */
export const MODEL_PRESETS = {
  development: {
    pm: "haiku",
    subagent: "haiku",
    forceSubagent: true,
  },
  live: {
    pm: "fable",
    subagent: "opus",
    effort: "high",
    subagentEffort: "high",
  },
} as const satisfies Record<"development" | "live", ModelPreset>;

/** The preset with the user's choices for the portfolio manager. Only the live preset takes them: development stays on Haiku. */
export function editedPreset(
  preset: ModelPreset,
  edits: HarnessEdits,
): ModelPreset {
  if (preset !== MODEL_PRESETS.live) return preset;
  const { pm, effort } = MODEL_PRESETS.live;
  return {
    ...preset,
    pm: editedChoice(edits, harnessKeys.model, pm, AGENT_MODELS),
    effort: editedChoice(
      edits,
      harnessKeys.effort,
      effort,
      CLAUDE_OPTIONS.efforts,
    ),
  };
}

/** The preset named `name`; `development` when no name is given. */
export function modelPreset(name: string | undefined): ModelPreset {
  if (name === undefined) return MODEL_PRESETS.development;
  if (name === "development" || name === "live") return MODEL_PRESETS[name];
  throw new Error(
    `--models takes ${Object.keys(MODEL_PRESETS).join(" or ")}, not ${name}.`,
  );
}
