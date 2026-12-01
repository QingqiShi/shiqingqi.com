import type { EffortLevel } from "@anthropic-ai/claude-agent-sdk";
import type { TeamSeat } from "./roster.ts";

/** The model families a seat can run on. */
export type SeatModel = "haiku" | "opus" | "fable";

/** The model of each role, and the thinking effort of every seat's session when the plan sets one. */
export interface ModelPlan {
  models: Record<TeamSeat["role"], SeatModel>;
  effort?: EffortLevel;
}

/**
 * The plans. A run uses `development` unless it is asked for `live` by
 * name: the owner decides when the stronger models run.
 */
export const MODEL_PLANS: Record<"development" | "live", ModelPlan> = {
  development: { models: { pm: "haiku", risk: "haiku", analyst: "haiku" } },
  live: {
    models: { pm: "fable", risk: "fable", analyst: "opus" },
    effort: "high",
  },
};

/** The plan named `name`; `development` when no name is given. */
export function modelPlan(name: string | undefined): ModelPlan {
  if (name === undefined) return MODEL_PLANS.development;
  if (name === "development" || name === "live") return MODEL_PLANS[name];
  throw new Error(
    `--models takes ${Object.keys(MODEL_PLANS).join(" or ")}, not ${name}.`,
  );
}
