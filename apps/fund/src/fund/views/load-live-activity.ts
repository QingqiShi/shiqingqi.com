import { eq, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { meetings } from "../fund-schema.ts";
import { timelineEvents } from "../timeline/timeline-schema.ts";

/** A seat in a turn, with the tool it called last in that turn. */
export interface WorkingSeat {
  seat: string;
  tool: string | null;
}

/** What the runner's timeline says of a session now. */
export interface LiveActivity {
  /** The seconds since the site last got a line of the session's timeline. */
  quietFor: number;
  /** The seats in a turn in the run that reported last. */
  working: WorkingSeat[];
}

/** The columns of one row that give who is at work in the session, for `liveActivityOf`. */
export function liveActivityColumns(meetingId: string) {
  return {
    quietFor: sql<string | null>`(
      select extract(epoch from now() - max(${timelineEvents.receivedAt}))
      from ${timelineEvents}
      where ${timelineEvents.meetingId} = ${meetingId}
    )`,
    working: sql<WorkingSeat[]>`(
      select coalesce(
        json_agg(
          json_build_object(
            'seat', turns.seat,
            'tool', case when turns.tool_line > turns.started then turns.tool end
          )
          order by turns.seat
        ),
        '[]'::json
      )
      from (
        select
          seat,
          coalesce(max(line) filter (where event = 'turn_start'), -1) as started,
          coalesce(max(line) filter (where event = 'turn_end'), -1) as ended,
          coalesce(max(line) filter (where event = 'tool'), -1) as tool_line,
          (array_agg(fields ->> 'name' order by line desc) filter (where event = 'tool'))[1] as tool
        from timeline_events
        where meeting_id = ${meetingId}
          and seat is not null
          and run = (
            select max(latest.run) from timeline_events latest
            where latest.meeting_id = ${meetingId}
          )
        group by seat
      ) turns
      where turns.started > turns.ended
    )`,
  };
}

/** Who is at work from the columns of `liveActivityColumns`; null when the session's runner reported nothing. */
export function liveActivityOf({
  quietFor,
  working,
}: {
  quietFor: string | null;
  working: WorkingSeat[];
}): LiveActivity | null {
  if (quietFor === null) return null;
  return { quietFor: Math.max(0, Math.round(Number(quietFor))), working };
}

/** Who is at work in the session, from the timeline lines its runner reported; null when it reported none. */
export async function loadLiveActivity(
  db: FundDb,
  meetingId: string,
): Promise<LiveActivity | null> {
  const row = (
    await db
      .select(liveActivityColumns(meetingId))
      .from(meetings)
      .where(eq(meetings.id, meetingId))
  ).at(0);
  return row === undefined ? null : liveActivityOf(row);
}
