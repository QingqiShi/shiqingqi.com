import { z } from "zod";
import type { RunnerEventItem } from "../runner/runner-event-item.ts";

/** The context window that applies to the runner processes that started at `from` or later, until the next rule's `from`. */
export interface ContextLimit {
  from: number;
  window: number;
  compactAt: number;
}

export const contextLimitsSchema = z
  .array(
    z.object({
      from: z.iso.datetime({ offset: true }),
      window: z.number().int().positive(),
      compactAt: z.number().int().positive(),
    }),
  )
  .min(1)
  .transform((limits) =>
    limits
      .map((limit) => ({ ...limit, from: Date.parse(limit.from) }))
      .sort((a, b) => a.from - b.from),
  );

/** One agent session's Claude Code transcript, with the team session and agent it belongs to. */
export interface AgentSessionTranscript {
  teamSessionId: string;
  agent: string;
  /** The lines of its `.jsonl` file. */
  lines: Iterable<string>;
}

const lineSchema = z.looseObject({
  type: z.string().optional(),
  subtype: z.string().optional(),
  isSidechain: z.boolean().optional(),
  timestamp: z.string().optional(),
  message: z
    .looseObject({
      id: z.string().optional(),
      usage: z
        .looseObject({
          input_tokens: z.number().nullish(),
          cache_read_input_tokens: z.number().nullish(),
          cache_creation_input_tokens: z.number().nullish(),
        })
        .nullish(),
    })
    .optional(),
});

/**
 * The `context` runner events that the runner would have written for these
 * agent sessions, from their Claude Code transcripts, for runner processes
 * that wrote none: one reading per response of the main agent, at its first
 * line, with the tokens that the response read. A line belongs to the latest
 * runner process of its team session that started at or before it.
 * `compactions` counts the agent's compactions in that runner process so
 * far. `limits` gives each runner process its window and compaction point;
 * a runner process in `measured` wrote its own readings and gets none.
 * The readings are keyed by team session and process start, in epoch
 * milliseconds, as `${teamSessionId}/${processStartedAtMs}`.
 */
export function contextReadings(
  transcripts: readonly AgentSessionTranscript[],
  processes: ReadonlyMap<string, readonly number[]>,
  limits: readonly ContextLimit[],
  measured: ReadonlySet<string> = new Set(),
): Map<string, RunnerEventItem[]> {
  const readings = new Map<string, RunnerEventItem[]>();
  const compactions = new Map<string, number>();
  for (const { teamSessionId, agent, lines } of transcripts) {
    const starts = [...(processes.get(teamSessionId) ?? [])].sort(
      (a, b) => a - b,
    );
    const seen = new Set<string | undefined>();
    for (const text of lines) {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        continue;
      }
      const line = lineSchema.safeParse(json).data;
      if (line === undefined || line.isSidechain === true) continue;
      if (line.timestamp === undefined) continue;
      const at = Date.parse(line.timestamp);
      const process = starts.findLast((start) => start <= at);
      if (process === undefined) continue;
      const key = `${teamSessionId}/${String(process)}`;
      const counted = `${key}/${agent}`;
      if (line.type === "system" && line.subtype === "compact_boundary") {
        compactions.set(counted, (compactions.get(counted) ?? 0) + 1);
        continue;
      }
      if (line.type !== "assistant" || line.message === undefined) continue;
      if (measured.has(key)) continue;
      if (seen.has(line.message.id)) continue;
      seen.add(line.message.id);
      const usage = line.message.usage;
      const tokens =
        (usage?.input_tokens ?? 0) +
        (usage?.cache_read_input_tokens ?? 0) +
        (usage?.cache_creation_input_tokens ?? 0);
      if (tokens === 0) continue;
      const limit = limits.findLast(({ from }) => from <= process);
      if (limit === undefined) {
        throw new Error(
          `No context limit applies to the runner process that started at ${new Date(process).toISOString()}.`,
        );
      }
      const forProcess = readings.get(key) ?? [];
      readings.set(key, forProcess);
      forProcess.push({
        at: line.timestamp,
        agent,
        event: "context",
        fields: {
          tokens,
          window: limit.window,
          compactAt: limit.compactAt,
          compactions: compactions.get(counted) ?? 0,
        },
      });
    }
  }
  return readings;
}
