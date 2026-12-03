import { and, asc, eq, inArray, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { timelineEvents } from "../timeline/timeline-schema.ts";

/** A line of the runner's timeline that a replay shows. */
export interface ReplayEvent {
  /** Epoch milliseconds on the runner's clock. */
  at: number;
  run: string;
  seat: string | null;
  event: string;
  /** The tool of a `tool` event. */
  tool: string | null;
  /** The position in the record of an `entry` event. */
  position: number | null;
}

/** The turns, the tool calls and the entries of the session as its runner reported them, in order; none when it reported nothing. */
export async function loadReplayEvents(
  db: FundDb,
  meetingId: string,
): Promise<ReplayEvent[]> {
  const rows = await db
    .select({
      at: timelineEvents.at,
      run: timelineEvents.run,
      seat: timelineEvents.seat,
      event: timelineEvents.event,
      tool: sql<string | null>`${timelineEvents.fields} ->> 'name'`,
      position: sql<string | null>`${timelineEvents.fields} ->> 'position'`,
    })
    .from(timelineEvents)
    .where(
      and(
        eq(timelineEvents.meetingId, meetingId),
        inArray(timelineEvents.event, [
          "turn_start",
          "turn_end",
          "tool",
          "entry",
        ]),
      ),
    )
    .orderBy(asc(timelineEvents.run), asc(timelineEvents.line));
  return rows.map((row) => ({
    at: row.at.getTime(),
    run: row.run.toISOString(),
    seat: row.seat,
    event: row.event,
    tool: row.event === "tool" ? row.tool : null,
    position:
      row.event === "entry" && row.position !== null
        ? Number(row.position)
        : null,
  }));
}
