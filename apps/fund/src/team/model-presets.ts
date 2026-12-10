import type { EffortLevel } from "@anthropic-ai/claude-agent-sdk";
import type { TeamAgent } from "./roster.ts";

/** The model families an agent can run on. */
export type AgentModel = "haiku" | "sonnet" | "opus" | "fable";

/** The model of each role, the default model of the subagents that the agents start, and the thinking effort of every agent session when the preset sets one. */
export interface ModelPreset {
  models: Record<TeamAgent["role"], AgentModel>;
  /** The model of a subagent when the agent's call names none. */
  subagent: AgentModel;
  effort?: EffortLevel;
}

/**
 * The presets. A runner process uses `development` unless it is asked for
 * `live` by name: the user decides when the stronger models run. An
 * agent's call of a subagent can still name any model for that subagent.
 */
export const MODEL_PRESETS: Record<"development" | "live", ModelPreset> = {
  development: {
    models: { pm: "haiku", risk: "haiku", analyst: "haiku" },
    subagent: "haiku",
  },
  live: {
    models: { pm: "fable", risk: "fable", analyst: "opus" },
    subagent: "sonnet",
    effort: "high",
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
