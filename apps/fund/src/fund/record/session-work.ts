import { and, asc, eq, gt } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings, recordEntries, reminders, seats } from "../fund-schema.ts";
import { REMINDER_CANCELLED } from "../reminders/cancel-reminder.ts";
import { getOrders } from "../trading/get-orders.ts";
import { seatStatus } from "../trading/seat-status.ts";
import type { Order } from "../types.ts";

/** An order in the terms the seats read it in. */
export interface WorkOrder {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  quantity: number;
  limitPrice: number;
  status: string;
}

/** What the book shows that one seat did in one session. */
export interface SessionWork {
  /** The orders the seat proposed in the session, with their status now. */
  proposed: WorkOrder[];
  /** The orders of earlier sessions that the seat cancelled or withdrew in the session, with their status now. */
  cancelled: WorkOrder[];
  /** The orders the seat signed off in the session, with the decision. */
  signedOff: (WorkOrder & { verdict: "approve" | "veto" })[];
  /** The reminders the seat set in the session, with their status now. */
  remindersSet: {
    id: string;
    seat: string;
    dueOn: string;
    body: string;
    status: "pending" | "cancelled";
  }[];
  /** The reminders the seat cancelled in the session, each with the reason, as the record says. */
  remindersCancelled: string[];
}

const workOrder = ({
  id,
  symbol,
  side,
  quantity,
  limitPrice,
  status,
}: Omit<WorkOrder, "status"> & { status: Order["status"] }): WorkOrder => ({
  id,
  symbol,
  side,
  quantity,
  limitPrice,
  status: seatStatus(status),
});

/**
 * The orders of earlier sessions that the PM cancelled in the session
 * `meetingId`, and the proposals it withdrew in it: one session runs at a
 * time, so those withdrawn between its start and the next session's.
 */
async function cancelledFromEarlier(
  db: FundDb,
  meetingId: string,
  now: Date,
): Promise<WorkOrder[]> {
  const [meeting] = await db
    .select({ openedAt: meetings.openedAt })
    .from(meetings)
    .where(eq(meetings.id, meetingId));
  const next = (
    await db
      .select({ openedAt: meetings.openedAt })
      .from(meetings)
      .where(gt(meetings.openedAt, meeting.openedAt))
      .orderBy(asc(meetings.openedAt))
      .limit(1)
  ).at(0);
  const orders = [
    ...(await getOrders(db, { cancelledIn: meetingId }, { now })),
    ...(await getOrders(
      db,
      {
        withdrawnBetween: { from: meeting.openedAt, before: next?.openedAt },
      },
      { now },
    )),
  ];
  return orders.filter((order) => order.meetingId !== meetingId).map(workOrder);
}

/**
 * What the book shows that `seatId` did in the session `meetingId`, for a
 * seat whose session carries on and that does not remember it: only the
 * portfolio manager proposes, and an order's terms are in the share units
 * of now (`getOrders`).
 */
export async function sessionWork(
  db: FundDb,
  { meetingId, seatId, now }: { meetingId: string; seatId: string; now: Date },
): Promise<SessionWork> {
  const role = (
    await db
      .select({ role: seats.role })
      .from(seats)
      .where(eq(seats.id, seatId))
  ).at(0)?.role;
  const proposed =
    role === "pm"
      ? (await getOrders(db, { meetingId }, { now })).map(workOrder)
      : [];
  const cancelled =
    role === "pm" ? await cancelledFromEarlier(db, meetingId, now) : [];
  const signedOff = (await getOrders(db, { ofMeeting: meetingId }, { now }))
    .filter(
      (order) => order.signedBy === seatId && order.signoffVerdict !== null,
    )
    .map((order) => ({
      ...workOrder(order),
      verdict: order.signoffVerdict ?? "approve",
    }));
  const remindersSet = await db
    .select({
      id: reminders.id,
      seat: reminders.seat,
      dueOn: reminders.dueOn,
      body: reminders.body,
      status: reminders.status,
    })
    .from(reminders)
    .where(
      and(
        eq(reminders.createdBy, seatId),
        eq(reminders.createdInMeetingId, meetingId),
      ),
    )
    .orderBy(reminders.createdAt);
  const remindersCancelled = (
    await db
      .select({ body: recordEntries.body })
      .from(recordEntries)
      .where(
        and(
          eq(recordEntries.meetingId, meetingId),
          eq(recordEntries.seat, seatId),
          eq(recordEntries.kind, REMINDER_CANCELLED),
        ),
      )
      .orderBy(recordEntries.position)
  ).map((entry) => entry.body);
  return { proposed, cancelled, signedOff, remindersSet, remindersCancelled };
}
