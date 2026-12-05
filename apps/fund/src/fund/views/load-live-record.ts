import { asc, eq, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { meetings, orders, recordEntries, seats } from "../fund-schema.ts";
import { recordEntriesOf } from "../record/read-record.ts";
import type { Meeting, Seat } from "../types.ts";
import {
  liveActivityColumns,
  liveActivityOf,
  type LiveActivity,
} from "./load-live-activity.ts";
import { recordLine, type RecordLine } from "./load-meeting.ts";

/** A seat as the room of a live session draws it. */
export type RoomSeat = Pick<Seat, "id" | "role" | "name"> & {
  dismissed: boolean;
};

/** A seat as a replay draws it, with when it was on the team. */
export type ReplaySeat = RoomSeat & {
  /** ISO instants. */
  createdAt: string;
  dismissedAt: string | null;
};

/** What a live session page polls for: the session's status, the entries after a position, the team now, and who is at work. */
export interface LiveRecord {
  status: Meeting["status"];
  record: RecordLine[];
  /** Null when the team is still as the stamp that the poll sent. */
  seats: ReplaySeat[] | null;
  /** The stamp of the team, for the next poll to send. */
  seatsStamp: string;
  /** Changes whenever an order of the session is proposed, signed, cancelled or filled. */
  orders: string;
  /** Null when the session's runner reports no timeline. */
  activity: LiveActivity | null;
}

/** Every seat, oldest first, with when it joined and when it was let go. */
export async function loadReplaySeats(db: FundDb): Promise<ReplaySeat[]> {
  const rows = await db
    .select({
      id: seats.id,
      role: seats.role,
      name: seats.name,
      createdAt: seats.createdAt,
      dismissedAt: seats.dismissedAt,
    })
    .from(seats)
    .orderBy(asc(seats.createdAt), asc(seats.id));
  return rows.map((row) => ({
    ...row,
    dismissed: row.dismissedAt !== null,
    createdAt: row.createdAt.toISOString(),
    dismissedAt: row.dismissedAt?.toISOString() ?? null,
  }));
}

/** A hash of the orders proposed or cancelled in the session, each with its status. */
function ordersStampColumn(meetingId: string) {
  return sql<string>`(
    select md5(coalesce(string_agg(${orders.id}::text || ':' || ${orders.status}, ',' order by ${orders.id}), ''))
    from ${orders}
    where ${orders.meetingId} = ${meetingId} or ${orders.cancelInMeetingId} = ${meetingId}
  )`;
}

/** A hash that changes when a seat joins or is let go, or its name or role changes. */
const seatsStampColumn = sql<string>`(
  select md5(coalesce(string_agg(${seats.id} || ':' || ${seats.role} || ':' || ${seats.name} || ':' || coalesce(${seats.dismissedAt}::text, ''), ',' order by ${seats.createdAt}, ${seats.id}), ''))
  from ${seats}
)`;

/** The stamp of the session's orders: it changes whenever one of them is proposed, signed, cancelled or filled. */
export async function loadOrdersStamp(
  db: FundDb,
  meetingId: string,
): Promise<string> {
  const row = (
    await db
      .select({ stamp: ordersStampColumn(meetingId) })
      .from(meetings)
      .where(eq(meetings.id, meetingId))
  ).at(0);
  return row?.stamp ?? "";
}

/**
 * The session's status, its entries after the position `after`, the stamp
 * of its orders and who is at work, in one query while no entry came; the
 * seats only when they changed since `seenSeats`, the stamp of the team
 * that the poll before gave. Null when there is no such session.
 */
export async function loadLiveRecord(
  db: FundDb,
  meetingId: string,
  after: number,
  seenSeats?: string,
): Promise<LiveRecord | null> {
  const now = (
    await db
      .select({
        status: meetings.status,
        last: sql<number>`(
          select coalesce(max(${recordEntries.position}), 0)
          from ${recordEntries}
          where ${recordEntries.meetingId} = ${meetingId}
        )`,
        orders: ordersStampColumn(meetingId),
        seats: seatsStampColumn,
        ...liveActivityColumns(meetingId),
      })
      .from(meetings)
      .where(eq(meetings.id, meetingId))
  ).at(0);
  if (now === undefined) return null;
  const [entries, roomSeats] = await Promise.all([
    now.last > after ? recordEntriesOf(db, meetingId, after) : [],
    now.seats === seenSeats ? null : loadReplaySeats(db),
  ]);
  return {
    status: now.status,
    record: entries.map(recordLine),
    seats: roomSeats,
    seatsStamp: now.seats,
    orders: now.orders,
    activity: liveActivityOf(now),
  };
}
