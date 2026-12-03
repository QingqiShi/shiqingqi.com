import { and, asc, count, eq, gte, inArray, max, or, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { orders, recordEntries } from "../fund-schema.ts";
import { roomOf, RUN_BOUNDARIES, type RoomState } from "../record/room-of.ts";
import type { Meeting } from "../types.ts";
import { loadLiveActivity, type LiveActivity } from "./load-live-activity.ts";
import {
  loadOrdersStamp,
  loadReplaySeats,
  type ReplaySeat,
} from "./load-live-record.ts";

/** The team in its room, as the Desk shows the latest session. */
export interface TeamRoom {
  /** Every seat, oldest first. */
  seats: ReplaySeat[];
  /** The room after the last entry. */
  room: RoomState;
  /** How many meetings the portfolio manager has held in it. */
  meetings: number;
  /** How many orders were proposed in it. */
  orders: number;
  /** Null when the session is over. */
  live: {
    /** The position of the last entry that `room` and `meetings` count. */
    after: number;
    /** The stamp of the session's orders. */
    orders: string;
    activity: LiveActivity | null;
  } | null;
}

/**
 * The entries that the room of the Desk needs: the starts of the meetings,
 * and all since the last start or end of a run. One statement, so that the
 * room, the count and the position agree while the session runs.
 */
function roomEntries(db: FundDb, meetingId: string) {
  const lastBoundary = db
    .select({ position: max(recordEntries.position) })
    .from(recordEntries)
    .where(
      and(
        eq(recordEntries.meetingId, meetingId),
        inArray(recordEntries.kind, RUN_BOUNDARIES),
      ),
    );
  return db
    .select({
      position: recordEntries.position,
      seat: recordEntries.seat,
      kind: recordEntries.kind,
      toSeats: recordEntries.toSeats,
    })
    .from(recordEntries)
    .where(
      and(
        eq(recordEntries.meetingId, meetingId),
        or(
          eq(recordEntries.kind, "meeting_start"),
          gte(recordEntries.position, sql`coalesce((${lastBoundary}), 0)`),
        ),
      ),
    )
    .orderBy(asc(recordEntries.position));
}

export async function loadTeamRoom(
  db: FundDb,
  session: Pick<Meeting, "id" | "status">,
): Promise<TeamRoom> {
  const isLive = session.status === "open";
  const [seats, entries, proposed, stamp, activity] = await Promise.all([
    loadReplaySeats(db),
    roomEntries(db, session.id),
    db
      .select({ n: count() })
      .from(orders)
      .where(eq(orders.meetingId, session.id)),
    isLive ? loadOrdersStamp(db, session.id) : "",
    isLive ? loadLiveActivity(db, session.id) : null,
  ]);
  return {
    seats,
    room: roomOf(entries, seats.find((seat) => seat.role === "pm")?.id),
    meetings: entries.filter((entry) => entry.kind === "meeting_start").length,
    orders: proposed.at(0)?.n ?? 0,
    live: isLive
      ? { after: entries.at(-1)?.position ?? 0, orders: stamp, activity }
      : null,
  };
}
