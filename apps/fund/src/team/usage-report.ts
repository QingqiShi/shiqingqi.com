import type {
  ModelUsage,
  SDKRateLimitInfo,
} from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

type Totals = Pick<
  ModelUsage,
  | "inputTokens"
  | "outputTokens"
  | "cacheReadInputTokens"
  | "cacheCreationInputTokens"
  | "webSearchRequests"
  | "costUSD"
>;

const windowsSchema = z.object({
  unifiedWindows: z.record(
    z.string(),
    z.object({
      utilization: z.number().optional(),
      resetsAt: z.number().optional(),
      status: z.string().optional(),
    }),
  ),
});

function share(utilization: number | undefined): string {
  return utilization === undefined
    ? "utilization not given"
    : `${(utilization * 100).toFixed(1)}% used`;
}

function resets(resetsAt: number | undefined): string {
  return resetsAt === undefined
    ? ""
    : `, resets ${new Date(resetsAt * 1000).toISOString()}`;
}

/** One line per rate-limit window. The figures are in a field that the SDK's type does not declare. */
function describeRate(info: SDKRateLimitInfo): string[] {
  const windows = windowsSchema.safeParse(info);
  if (windows.success && Object.keys(windows.data.unifiedWindows).length > 0) {
    return Object.entries(windows.data.unifiedWindows).map(
      ([name, window]) =>
        `${name}: ${window.status ?? info.status}, ${share(window.utilization)}${resets(window.resetsAt)}`,
    );
  }
  return [
    `${info.rateLimitType ?? "limit"}: ${info.status}, ${share(info.utilization)}${resets(info.resetsAt)}`,
  ];
}

const NO_USAGE: Totals = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadInputTokens: 0,
  cacheCreationInputTokens: 0,
  webSearchRequests: 0,
  costUSD: 0,
};

const FIELDS = [
  "inputTokens",
  "outputTokens",
  "cacheReadInputTokens",
  "cacheCreationInputTokens",
  "webSearchRequests",
  "costUSD",
] as const;

function addUsage(
  into: Record<string, Totals>,
  modelUsage: Record<string, Totals>,
): void {
  for (const [model, usage] of Object.entries(modelUsage)) {
    const totals = (into[model] ??= { ...NO_USAGE });
    for (const field of FIELDS) totals[field] += usage[field];
  }
}

interface AgentSessionTotals {
  costUsd: number;
  modelUsage: Record<string, Totals>;
}

/** What one turn of an agent session used. */
export type TurnUsage = AgentSessionTotals;

/**
 * What one turn used. The result of a resumed agent session carries the
 * totals of the agent session since its start. The turn's usage is
 * therefore the difference from the previous result of that agent session.
 * When a total went down, the count started again, and the result itself is
 * the turn's usage.
 */
function turnUsage(
  previous: AgentSessionTotals | undefined,
  current: AgentSessionTotals,
): AgentSessionTotals {
  if (previous === undefined) return current;
  const restarted =
    current.costUsd < previous.costUsd ||
    Object.entries(previous.modelUsage).some(([model, before]) => {
      if (!(model in current.modelUsage)) return true;
      const now = current.modelUsage[model];
      return FIELDS.some((field) => now[field] < before[field]);
    });
  if (restarted) return current;
  const modelUsage: Record<string, Totals> = {};
  for (const [model, now] of Object.entries(current.modelUsage)) {
    const before = previous.modelUsage[model] ?? NO_USAGE;
    const turn = { ...NO_USAGE };
    for (const field of FIELDS) turn[field] = now[field] - before[field];
    modelUsage[model] = turn;
  }
  return { costUsd: current.costUsd - previous.costUsd, modelUsage };
}

/** What a runner process used: tokens by model, the SDK's cost figure, tool calls and the rate limits seen. */
export class UsageReport {
  readonly startedAt = Date.now();
  readonly models: Record<string, Totals> = {};
  readonly toolCalls: Record<string, number> = {};
  readonly agentsUsed = new Set<string>();
  costUsd = 0;
  sessions = 0;
  /** The turns that only heard speech, also counted separately. */
  readonly hearing: {
    sessions: number;
    costUsd: number;
    models: Record<string, Totals>;
  } = { sessions: 0, costUsd: 0, models: {} };
  readonly #cutAnswers = new Map<string, number>();
  readonly #sessionTotals = new Map<string, AgentSessionTotals>();
  readonly #rates = new Map<string, SDKRateLimitInfo>();
  /** The models of each subagent that an agent started, by the agent's call that started it. */
  readonly #subagents = new Map<string, Set<string>>();

  rate(info: SDKRateLimitInfo): void {
    this.#rates.set(info.rateLimitType ?? "limit", info);
  }

  /** The newest rate-limit information of each kind, one line each. */
  rates(): string[] {
    return [...this.#rates.values()].flatMap(describeRate);
  }

  /** Records how many tool answers were cut in an agent session's whole transcript. A resumed agent session replaces its earlier count. */
  transcript(sessionId: string, cutAnswers: number): void {
    this.#cutAnswers.set(sessionId, cutAnswers);
  }

  /** A subagent, started by the agent's call `callId`, called `model`. */
  subagent(callId: string, model: string): void {
    const models = this.#subagents.get(callId) ?? new Set<string>();
    models.add(model);
    this.#subagents.set(callId, models);
  }

  #subagentLine(): string {
    const counts: Record<string, number> = {};
    for (const models of this.#subagents.values()) {
      for (const model of models) counts[model] = (counts[model] ?? 0) + 1;
    }
    const byModel = Object.entries(counts)
      .map(([model, count]) => `${model} ${String(count)}`)
      .join(", ");
    return `subagents the agents started: ${String(this.#subagents.size)}${byModel === "" ? "" : ` (by model: ${byModel})`}; their tokens are in modelUsage`;
  }

  toolCall(name: string): void {
    this.toolCalls[name] = (this.toolCalls[name] ?? 0) + 1;
  }

  /**
   * Adds the result of one turn of an agent session, and returns what the
   * turn used. `hearing` is true for a turn that only heard speech. `again`
   * is true for a later result of the same turn, for example after a
   * subagent that ran in the background ends.
   */
  result(
    agentId: string,
    sessionId: string,
    costUsd: number,
    modelUsage: Record<string, ModelUsage>,
    hearing = false,
    again = false,
  ): TurnUsage {
    const totals = { costUsd, modelUsage };
    const turn = turnUsage(this.#sessionTotals.get(sessionId), totals);
    this.#sessionTotals.set(sessionId, totals);
    if (!again) this.sessions += 1;
    this.agentsUsed.add(agentId);
    this.costUsd += turn.costUsd;
    addUsage(this.models, turn.modelUsage);
    if (hearing) {
      if (!again) this.hearing.sessions += 1;
      this.hearing.costUsd += turn.costUsd;
      addUsage(this.hearing.models, turn.modelUsage);
    }
    return turn;
  }

  /** The usage as JSON, for `close_team_session`. */
  summary() {
    return {
      durationSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      sessions: this.sessions,
      agentsUsed: [...this.agentsUsed],
      toolCalls: this.toolCalls,
      modelUsage: this.models,
      costUsd: Number(this.costUsd.toFixed(4)),
      hearing: {
        sessions: this.hearing.sessions,
        modelUsage: this.hearing.models,
        costUsd: Number(this.hearing.costUsd.toFixed(4)),
      },
    };
  }

  #transcriptLine(): string {
    const counts = [...this.#cutAnswers.values()];
    const cut = counts.reduce((total, count) => total + count, 0);
    return `transcripts read: ${String(counts.length)}; tool answers the agent process cut: ${String(cut)}`;
  }

  lines(): string[] {
    const summary = this.summary();
    const calls = Object.entries(summary.toolCalls)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => `${name} ${String(count)}`)
      .join(", ");
    return [
      `duration: ${String(summary.durationSeconds)} s, sessions: ${String(summary.sessions)}, agents: ${summary.agentsUsed.join(", ") || "-"}`,
      `tool calls: ${calls || "-"}`,
      `modelUsage: ${JSON.stringify(summary.modelUsage)}`,
      `cost figure of the SDK (list prices, not billed on the subscription): USD ${summary.costUsd.toFixed(4)}`,
      `of these, turns that only heard speech: ${String(summary.hearing.sessions)}, modelUsage: ${JSON.stringify(summary.hearing.modelUsage)}, cost figure: USD ${summary.hearing.costUsd.toFixed(4)}`,
      this.#subagentLine(),
      this.#transcriptLine(),
      ...this.rates().map((line) => `utilization at the end: ${line}`),
    ];
  }
}
