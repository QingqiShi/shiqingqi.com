import { asc, eq, or } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { meetings, orders, seats } from "../fund-schema.ts";
import { recordEntriesOf } from "../record/read-record.ts";
import type { Meeting, Seat } from "../types.ts";
import { loadLiveActivity, type LiveActivity } from "./load-live-activity.ts";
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
  seats: ReplaySeat[];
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

/** The orders proposed or cancelled in the session, each with its status, as one string to compare. */
export async function loadOrdersStamp(
  db: FundDb,
  meetingId: string,
): Promise<string> {
  const rows = await db
    .select({ id: orders.id, status: orders.status })
    .from(orders)
    .where(
      or(
        eq(orders.meetingId, meetingId),
        eq(orders.cancelInMeetingId, meetingId),
      ),
    )
    .orderBy(asc(orders.id));
  return rows.map((row) => `${row.id}:${row.status}`).join(",");
}

/** The session's status, its entries after the position `after`, and the seats; null when there is no such session. */
export async function loadLiveRecord(
  db: FundDb,
  meetingId: string,
  after: number,
): Promise<LiveRecord | null> {
  const [meeting, entries, roomSeats, ordersStamp, activity] =
    await Promise.all([
      db
        .select({ status: meetings.status })
        .from(meetings)
        .where(eq(meetings.id, meetingId))
        .then((rows) => rows.at(0)),
      recordEntriesOf(db, meetingId, after),
      loadReplaySeats(db),
      loadOrdersStamp(db, meetingId),
      loadLiveActivity(db, meetingId),
    ]);
  if (meeting === undefined) return null;
  return {
    status: meeting.status,
    record: entries.map(recordLine),
    seats: roomSeats,
    orders: ordersStamp,
    activity,
  };
}
