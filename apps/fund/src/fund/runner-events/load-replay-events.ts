import "server-only";
import type { BlobStore } from "../blobs/types.ts";
import { agentContextOf, type AgentContext } from "./agent-context-of.ts";
import {
  eventsOrFallback,
  listEventProcesses,
  readProcess,
} from "./list-event-processes.ts";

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

const REPLAYED = new Set([
  "turn_start",
  "turn_end",
  "tool",
  "entry",
  "context",
]);

/** The turns, tool calls, message log entries and agents' contexts of the team session, as its runner processes wrote them, in order. Empty when they wrote none. */
export async function loadReplayEvents(
  blobs: BlobStore | null,
  teamSessionId: string,
): Promise<ReplayEvent[]> {
  if (blobs === null) return [];
  return eventsOrFallback(async () => {
    const processes = await listEventProcesses(blobs, teamSessionId);
    const read = await Promise.all(
      processes.map((process) => readProcess(blobs, teamSessionId, process)),
    );
    return read.flatMap(({ events }, index) => {
      const processStartedAt = new Date(processes[index].process).toISOString();
      return events
        .filter(({ event }) => REPLAYED.has(event))
        .map(({ at, agent, event, fields }) => ({
          at: Date.parse(at),
          processStartedAt,
          agent: agent ?? null,
          event,
          tool:
            event === "tool" && typeof fields.name === "string"
              ? fields.name
              : null,
          position:
            event === "entry" && typeof fields.position === "number"
              ? fields.position
              : null,
          context:
            event === "context" ? (agentContextOf(fields) ?? null) : null,
        }));
    });
  }, []);
}
