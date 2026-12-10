import type { EffortLevel } from "@anthropic-ai/claude-agent-sdk";
import type { TeamAgent } from "./roster.ts";

/** The model families an agent can run on. */
export type AgentModel = "haiku" | "opus" | "fable";

/** The model of each role, and the thinking effort of every agent session when the preset sets one. */
export interface ModelPreset {
  models: Record<TeamAgent["role"], AgentModel>;
  effort?: EffortLevel;
}

/**
 * The presets. A runner process uses `development` unless it is asked for
 * `live` by name: the user decides when the stronger models run.
 */
export const MODEL_PRESETS: Record<"development" | "live", ModelPreset> = {
  development: { models: { pm: "haiku", risk: "haiku", analyst: "haiku" } },
  live: {
    models: { pm: "fable", risk: "fable", analyst: "opus" },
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
