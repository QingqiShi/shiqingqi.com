import { and, asc, eq, inArray, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import {
  agentContextOf,
  type AgentContext,
} from "../runner-events/agent-context-of.ts";
import { runnerEvents } from "../runner-events/runner-events-schema.ts";

/** One of the runner events that a replay shows. */
export interface ReplayEvent {
  /** Epoch milliseconds on the runner's clock. */
  at: number;
  processStartedAt: string;
  agent: string | null;
  event: string;
  /** The tool of a `tool` event. */
  tool: string | null;
  /** The position in the message log of an `entry` event. */
  position: number | null;
  /** The agent's context of a `context` event. */
  context: AgentContext | null;
}

/** The turns, tool calls, message log entries and agents' contexts of the team session, as its runner reported them, in order. Empty when it reported nothing. */
export async function loadReplayEvents(
  db: FundDb,
  teamSessionId: string,
): Promise<ReplayEvent[]> {
  const rows = await db
    .select({
      at: runnerEvents.at,
      processStartedAt: runnerEvents.processStartedAt,
      agent: runnerEvents.agent,
      event: runnerEvents.event,
      tool: sql<string | null>`${runnerEvents.fields} ->> 'name'`,
      position: sql<string | null>`${runnerEvents.fields} ->> 'position'`,
      fields: sql<unknown>`case when ${runnerEvents.event} = 'context' then ${runnerEvents.fields} end`,
    })
    .from(runnerEvents)
    .where(
      and(
        eq(runnerEvents.teamSessionId, teamSessionId),
        inArray(runnerEvents.event, [
          "turn_start",
          "turn_end",
          "tool",
          "entry",
          "context",
        ]),
      ),
    )
    .orderBy(asc(runnerEvents.processStartedAt), asc(runnerEvents.line));
  return rows.map((row) => ({
    at: row.at.getTime(),
    processStartedAt: row.processStartedAt.toISOString(),
    agent: row.agent,
    event: row.event,
    tool: row.event === "tool" ? row.tool : null,
    position:
      row.event === "entry" && row.position !== null
        ? Number(row.position)
        : null,
    context: agentContextOf(row.fields) ?? null,
  }));
}
