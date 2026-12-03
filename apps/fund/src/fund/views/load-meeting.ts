import { and, asc, eq, inArray, ne } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { orders, seats } from "../fund-schema.ts";
import { orderNow } from "../orders/status-now.ts";
import { PlatformError } from "../platform-error.ts";
import { readRecord } from "../record/read-record.ts";
import { unsolvedAtEnd } from "../record/unsolved-at-end.ts";
import {
  loadOrderExtras,
  orderInUnitsNow,
  type DeskNote,
  type OrderExtras,
} from "../trading/get-orders.ts";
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
> & {
  /** The shares recorded as filled. */
  filled: number;
  /** The owner's notes on the order, oldest first. */
  notes: OrderNoteView[];
};

/** A note that the owner left on an order, as a page shows it. */
export interface OrderNoteView {
  body: string;
  /** An ISO instant. */
  at: string;
}

/** The notes of an order as a page shows them. */
export function noteViews(notes: readonly DeskNote[] = []): OrderNoteView[] {
  return notes.map((note) => ({ body: note.note, at: note.at.toISOString() }));
}

/** An entry of a session's record, as a page shows it. */
export type RecordLine = Pick<
  RecordEntry,
  "id" | "position" | "seat" | "kind" | "toSeats" | "toEveryone" | "body"
> & {
  /** The ISO instant at which the site stored it. */
  at: string;
};

export function recordLine(entry: RecordEntry): RecordLine {
  return {
    id: entry.id,
    position: entry.position,
    seat: entry.seat,
    kind: entry.kind,
    toSeats: entry.toSeats,
    toEveryone: entry.toEveryone,
    body: entry.body,
    at: entry.createdAt.toISOString(),
  };
}

export interface MeetingView {
  meeting: Pick<Meeting, "id" | "date" | "status" | "minutes" | "openedAt">;
  /** Why the session stopped, while it is interrupted. */
  interruptNote: string | null;
  /** True when the portfolio manager's turns kept failing to the end of the session's last run. */
  pmCouldNotWork: boolean;
  record: RecordLine[];
  /** The orders proposed in the session, in the order they were proposed, each with its status as it stands now. */
  orders: MeetingOrder[];
  /** Earlier orders the portfolio manager cancelled in this session. */
  cancelled: MeetingOrder[];
}

/** An order as the pages show it, in the share units of now (`orderInUnitsNow`). */
export function meetingOrder(stored: Order, extras: OrderExtras): MeetingOrder {
  const order = orderInUnitsNow(stored, extras);
  return {
    filled: order.filledQuantity,
    notes: noteViews(extras.notesOf.get(order.id)),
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
    const extras = await loadOrderExtras(
      db,
      [...own, ...cancelled].map((order) => order.id),
    );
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
      record: entries.map(recordLine),
      orders: own.map((order) => meetingOrder(orderNow(order, today), extras)),
      cancelled: cancelled.map((order) => meetingOrder(order, extras)),
    };
  } catch (error) {
    if (error instanceof PlatformError) return null;
    throw error;
  }
}
