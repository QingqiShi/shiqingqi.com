import type { AgentActivity } from "./agent-activity.ts";

/** One step of an agent run as `agent_runs.transcript` keeps it: each value cut short. */
export interface AgentStepRecord {
  text: string | null;
  /** The summary of the model's thinking; absent from runs before it was kept. */
  reasoning?: string | null;
  calls: {
    id: string;
    tool: string;
    input: string;
    /** What the call did, as the home page says it; absent from runs before it was kept and for a call that did not run one of the run's tools. */
    activity?: AgentActivity;
  }[];
  results: { id: string; tool: string; output: string }[];
  finishReason: string;
}

export interface ModelTokens {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** The tokens of a run, by model id: the main agent and each sub-agent it called. */
export type AgentUsage = Record<string, ModelTokens>;
