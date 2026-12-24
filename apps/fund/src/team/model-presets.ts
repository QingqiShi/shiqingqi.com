import type { EffortLevel } from "@anthropic-ai/claude-agent-sdk";

/** The model families an agent can run on. */
export type AgentModel = "haiku" | "sonnet" | "opus" | "fable";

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
export const MODEL_PRESETS: Record<"development" | "live", ModelPreset> = {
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
};

/** The preset named `name`; `development` when no name is given. */
export function modelPreset(name: string | undefined): ModelPreset {
  if (name === undefined) return MODEL_PRESETS.development;
  if (name === "development" || name === "live") return MODEL_PRESETS[name];
  throw new Error(
    `--models takes ${Object.keys(MODEL_PRESETS).join(" or ")}, not ${name}.`,
  );
}
