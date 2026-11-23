import type {
  ModelUsage,
  SDKRateLimitInfo,
} from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import type { TranscriptFindings } from "./audit-transcript.ts";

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

/** One line per limit window; the windows' figures are in a field the SDK's type does not name. */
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

interface SessionTotals {
  costUsd: number;
  modelUsage: Record<string, Totals>;
}

/** What one turn of a session used. */
export type TurnUsage = SessionTotals;

/**
 * What one turn used. The result of a resumed session gives the totals of
 * the session from its start, so the turn is the difference from the
 * previous result of that session. A total that went down shows that the
 * count started again, and then the result is the turn.
 */
function turnUsage(
  previous: SessionTotals | undefined,
  current: SessionTotals,
): SessionTotals {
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

/** What a run used: tokens by model, the SDK's cost figure, tool calls and the rate limits seen. */
export class UsageReport {
  readonly startedAt = Date.now();
  readonly models: Record<string, Totals> = {};
  readonly toolCalls: Record<string, number> = {};
  readonly seatsUsed = new Set<string>();
  costUsd = 0;
  sessions = 0;
  /** The turns that only heard speech, counted again apart from the rest. */
  readonly hearing: {
    sessions: number;
    costUsd: number;
    models: Record<string, Totals>;
  } = { sessions: 0, costUsd: 0, models: {} };
  readonly #transcripts = new Map<string, TranscriptFindings>();
  readonly #sessionTotals = new Map<string, SessionTotals>();
  readonly #rates = new Map<string, SDKRateLimitInfo>();

  rate(info: SDKRateLimitInfo): void {
    this.#rates.set(info.rateLimitType ?? "limit", info);
  }

  /** The newest rate-limit information of each kind, one line each. */
  rates(): string[] {
    return [...this.#rates.values()].flatMap(describeRate);
  }

  /** The findings of a session's whole transcript; a resumed session replaces its earlier ones. */
  transcript(sessionId: string, findings: TranscriptFindings): void {
    this.#transcripts.set(sessionId, findings);
  }

  toolCall(name: string): void {
    this.toolCalls[name] = (this.toolCalls[name] ?? 0) + 1;
  }

  /**
   * Adds the result of one turn of a session and gives what the turn used;
   * `hearing` is true for a turn that only heard speech.
   */
  result(
    seatId: string,
    sessionId: string,
    costUsd: number,
    modelUsage: Record<string, ModelUsage>,
    hearing = false,
  ): TurnUsage {
    const totals = { costUsd, modelUsage };
    const turn = turnUsage(this.#sessionTotals.get(sessionId), totals);
    this.#sessionTotals.set(sessionId, totals);
    this.sessions += 1;
    this.seatsUsed.add(seatId);
    this.costUsd += turn.costUsd;
    addUsage(this.models, turn.modelUsage);
    if (hearing) {
      this.hearing.sessions += 1;
      this.hearing.costUsd += turn.costUsd;
      addUsage(this.hearing.models, turn.modelUsage);
    }
    return turn;
  }

  /** The usage as JSON, for `close_meeting`. */
  summary() {
    return {
      durationSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      sessions: this.sessions,
      seatsUsed: [...this.seatsUsed],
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
    const all = [...this.#transcripts.values()];
    const sum = (pick: (f: TranscriptFindings) => number) =>
      all.reduce((total, findings) => total + pick(findings), 0);
    const leaks = [...new Set(all.flatMap((findings) => findings.leaks))];
    return `transcripts read: ${String(all.length)}; ${leaks.length === 0 ? "no trace of the owner" : `traces of the owner: ${leaks.join(", ")}`}; the login name shows ${String(sum((f) => f.userName))} time(s); tool answers the agent process cut: ${String(sum((f) => f.cutAnswers))}`;
  }

  lines(): string[] {
    const summary = this.summary();
    const calls = Object.entries(summary.toolCalls)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => `${name} ${String(count)}`)
      .join(", ");
    return [
      `duration: ${String(summary.durationSeconds)} s, sessions: ${String(summary.sessions)}, seats: ${summary.seatsUsed.join(", ") || "-"}`,
      `tool calls: ${calls || "-"}`,
      `modelUsage: ${JSON.stringify(summary.modelUsage)}`,
      `cost figure of the SDK (list prices, not billed on the subscription): USD ${summary.costUsd.toFixed(4)}`,
      `of these, turns that only heard speech: ${String(summary.hearing.sessions)}, modelUsage: ${JSON.stringify(summary.hearing.modelUsage)}, cost figure: USD ${summary.hearing.costUsd.toFixed(4)}`,
      this.#transcriptLine(),
      ...this.rates().map((line) => `utilization at the end: ${line}`),
    ];
  }
}
