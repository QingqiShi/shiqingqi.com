import { and, asc, eq, inArray, ne } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { orders, seats } from "../fund-schema.ts";
import { orderNow } from "../orders/status-now.ts";
import { PlatformError } from "../platform-error.ts";
import { readRecord } from "../record/read-record.ts";
import { unsolvedAtEnd } from "../record/unsolved-at-end.ts";
import type { Meeting, Order, RecordEntry } from "../types.ts";
import { marketToday } from "./market-today.ts";

export type MeetingOrder = Pick<
  Order,
  | "id"
  | "side"
  | "quantity"
  | "symbol"
  | "limitPrice"
  | "placedFor"
  | "validUntil"
  | "status"
  | "rationale"
  | "unfilledPlan"
  | "signedBy"
  | "signoffVerdict"
  | "signoffNote"
  | "statusNote"
  | "cancelReason"
>;

export interface MeetingView {
  meeting: Pick<Meeting, "id" | "date" | "status" | "minutes" | "openedAt">;
  /** Why the session stopped, while it is interrupted. */
  interruptNote: string | null;
  /** True when the portfolio manager's turns kept failing to the end of the session's last run. */
  pmCouldNotWork: boolean;
  record: Pick<
    RecordEntry,
    "id" | "seat" | "kind" | "toSeats" | "toEveryone" | "body"
  >[];
  /** The orders proposed in the session, in the order they were proposed, each with its status as it stands now. */
  orders: MeetingOrder[];
  /** Earlier orders the portfolio manager cancelled in this session. */
  cancelled: MeetingOrder[];
}

export function meetingOrder(order: Order): MeetingOrder {
  return {
    id: order.id,
    side: order.side,
    quantity: order.quantity,
    symbol: order.symbol,
    limitPrice: order.limitPrice,
    placedFor: order.placedFor,
    validUntil: order.validUntil,
    status: order.status,
    rationale: order.rationale,
    unfilledPlan: order.unfilledPlan,
    signedBy: order.signedBy,
    signoffVerdict: order.signoffVerdict,
    signoffNote: order.signoffNote,
    statusNote: order.statusNote,
    cancelReason: order.cancelReason,
  };
}

/** One session: its minutes, its record in order and its orders with their outcome; null when there is no such session. */
export async function loadMeeting(
  db: FundDb,
  meetingId: string,
): Promise<MeetingView | null> {
  const today = marketToday(new Date());
  try {
    const { meeting, entries } = await readRecord(db, { meetingId });
    const [own, cancelled] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(eq(orders.meetingId, meetingId))
        .orderBy(asc(orders.createdAt)),
      db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.cancelInMeetingId, meetingId),
            ne(orders.meetingId, meetingId),
          ),
        )
        .orderBy(asc(orders.createdAt)),
    ]);
    const unsolvedIds = unsolvedAtEnd(entries).map((seat) => seat.seatId);
    const pmCouldNotWork =
      unsolvedIds.length > 0 &&
      (
        await db
          .select({ id: seats.id })
          .from(seats)
          .where(and(inArray(seats.id, unsolvedIds), eq(seats.role, "pm")))
          .limit(1)
      ).length > 0;
    return {
      meeting,
      pmCouldNotWork,
      interruptNote:
        meeting.status === "interrupted"
          ? (entries.findLast((entry) => entry.kind === "interrupted")?.body ??
            null)
          : null,
      record: entries.map((line) => ({
        id: line.id,
        seat: line.seat,
        kind: line.kind,
        toSeats: line.toSeats,
        toEveryone: line.toEveryone,
        body: line.body,
      })),
      orders: own.map((order) => meetingOrder(orderNow(order, today))),
      cancelled: cancelled.map(meetingOrder),
    };
  } catch (error) {
    if (error instanceof PlatformError) return null;
    throw error;
  }
}
