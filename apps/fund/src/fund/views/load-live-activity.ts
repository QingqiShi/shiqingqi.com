import { and, eq, isNotNull, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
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

/** Who is at work in the session, from the timeline lines its runner reported; null when it reported none. */
export async function loadLiveActivity(
  db: FundDb,
  meetingId: string,
): Promise<LiveActivity | null> {
  const ofMeeting = eq(timelineEvents.meetingId, meetingId);
  const line = timelineEvents.line;
  const event = timelineEvents.event;
  const [heard, seats] = await Promise.all([
    db
      .select({
        quietFor: sql<
          string | null
        >`extract(epoch from now() - max(${timelineEvents.receivedAt}))`,
      })
      .from(timelineEvents)
      .where(ofMeeting),
    db
      .select({
        seat: timelineEvents.seat,
        started: sql<number>`coalesce(max(${line}) filter (where ${event} = 'turn_start'), -1)`,
        ended: sql<number>`coalesce(max(${line}) filter (where ${event} = 'turn_end'), -1)`,
        toolLine: sql<number>`coalesce(max(${line}) filter (where ${event} = 'tool'), -1)`,
        tool: sql<
          string | null
        >`(array_agg(${timelineEvents.fields} ->> 'name' order by ${line} desc) filter (where ${event} = 'tool'))[1]`,
      })
      .from(timelineEvents)
      .where(
        and(
          ofMeeting,
          isNotNull(timelineEvents.seat),
          sql`${timelineEvents.run} = (select max(latest.run) from ${timelineEvents} latest where latest.meeting_id = ${meetingId})`,
        ),
      )
      .groupBy(timelineEvents.seat),
  ]);
  const quietFor = heard.at(0)?.quietFor ?? null;
  if (quietFor === null) return null;
  return {
    quietFor: Math.max(0, Math.round(Number(quietFor))),
    working: seats.flatMap((row) =>
      row.seat !== null && row.started > row.ended
        ? [
            {
              seat: row.seat,
              tool: row.toolLine > row.started ? row.tool : null,
            },
          ]
        : [],
    ),
  };
}
