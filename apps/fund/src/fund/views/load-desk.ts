import { and, asc, desc, eq, inArray } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import type { JsonValue } from "../corrections/correction-fields.ts";
import { meetings, orders, recordEntries, seats } from "../fund-schema.ts";
import { commission } from "../ledger/commission.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import type { WaitingDividend } from "../ledger/waiting-dividends.ts";
import type { WaitingSplit } from "../ledger/waiting-splits.ts";
import { addSessions } from "../market/add-sessions.ts";
import {
  loadUniverseProblem,
  type UniverseProblem,
} from "../market/load-universe-problem.ts";
import { sessionEnded } from "../market/session-ended.ts";
import { ordersNeedingCheck } from "../orders/orders-needing-check.ts";
import { ofMeeting } from "../trading/get-orders.ts";
import type { Meeting, Order } from "../types.ts";
import { answerableThrough } from "./answerable-through.ts";
import { fillFormOrder, type FillFormOrder } from "./fill-form-order.ts";
import { loadFundState, type FundState } from "./load-fund-state.ts";
import { meetingOrder, type MeetingOrder } from "./load-meeting.ts";
import { loadSeatNames, type SeatNames } from "./load-seat-names.ts";
import { marketToday } from "./market-today.ts";
import { orderView, type OrderView } from "./order-view.ts";

/**
 * An open order with what the owner's answer about it may cover. A fill
 * can be on any session from its first one, also on one recorded as not
 * filled.
 */
export interface OutcomeOrder extends FillFormOrder {
  placedFor: string;
  /** The last session that is over, for the answer "not filled"; null while the first open session still runs. */
  noFillThrough: string | null;
}

export interface PendingOrderView extends OutcomeOrder {
  checkedThrough: string | null;
  /** As `TicketView.lateFill`. */
  lateFill: FillFormOrder | null;
}

export interface TicketView extends OrderView {
  placedFor: string;
  /** The owner has said what happened in every session up to this date. */
  checkedThrough: string | null;
  unfilledPlan: string;
  rationale: string;
  signedBy: string | null;
  signoffNote: string | null;
  value: number;
  /** The broker's commission if all of it fills at the limit. */
  commission: number;
  /** Null before the order's first session, or once the owner has answered through today. */
  outcome: OutcomeOrder | null;
  /** The fill form from the order's first session, to change a day recorded as not filled to a fill. */
  lateFill: FillFormOrder | null;
}

/** An order that was live and that the PM cancelled in the latest meeting, which the owner may have to take off at the broker. */
export interface CancelledOrderView extends OrderView {
  reason: string | null;
  /** The fill form up to the day of the cancel; null before the order's first session. */
  fill: FillFormOrder | null;
}

/** A correction in force of a close that the valuation of a holding uses. */
export interface ValuationCorrection {
  id: string;
  symbol: string;
  /** The date of the bar. */
  date: string;
  field: string;
  raw: JsonValue;
  corrected: JsonValue;
  basis: string;
  author: string;
}

export interface DeskView {
  state: FundState;
  seatNames: SeatNames;
  /** The newest meeting of any status. */
  latestMeeting:
    | (Pick<Meeting, "id" | "date" | "status" | "minutes"> & {
        /** The orders that wait for the risk officer's sign-off, of this meeting or an earlier one. */
        waiting: number;
        /** The orders that the risk officer approved in it, of its day or an earlier one, which went live then, less those the PM cancelled. */
        approved: number;
        /** Why the meeting stopped, while it is interrupted. */
        interruptNote: string | null;
        /** The seats that could not work that day and were still down when it closed, as the runner said. */
        unsolved: { seatId: string; role: string | null; reason: string }[];
      })
    | null;
  /** The newest meeting for today or a later session, of any status; its live orders are the ones to place. */
  placingMeeting: Pick<Meeting, "id" | "date" | "status"> | null;
  pending: PendingOrderView[];
  tickets: TicketView[];
  /** Open orders from earlier sessions that still work at the broker, oldest first. */
  stillWorking: TicketView[];
  /** The orders that were live and that the PM cancelled in the latest meeting, in the order cancelled. */
  cancelled: CancelledOrderView[];
  /** The proposals of any day that wait for the risk officer's sign-off, oldest first. */
  waiting: MeetingOrder[];
  /** Splits of the data on shares the fund held, oldest first, that wait for the owner's confirmation. */
  splits: (WaitingSplit & { name: string })[];
  /** Dividends the data says the fund is owed, oldest first, that wait for the owner's record. */
  dividends: (WaitingDividend & { name: string })[];
  corrections: ValuationCorrection[];
  /** The newest attempt to update the universe from SPY's holdings file, when it was refused or failed. */
  universeProblem: UniverseProblem | null;
}

/** The first session an open order can still have filled in. */
function firstUnchecked(order: Order): string {
  return order.checkedThrough === null
    ? order.placedFor
    : addSessions(order.checkedThrough, 1);
}

const meetingColumns = {
  id: meetings.id,
  date: meetings.date,
  status: meetings.status,
  minutes: meetings.minutes,
};

/** What the Desk shows: the latest meeting, the orders that wait for the owner, and the orders to place. */
export async function loadDesk(db: FundDb): Promise<DeskView> {
  const now = new Date();
  const today = marketToday(now);
  const noFillThrough = (order: Order, through: string): string | null => {
    const ended = sessionEnded(through, now)
      ? through
      : addSessions(through, -1);
    return ended >= firstUnchecked(order) ? ended : null;
  };
  const [
    state,
    seatNames,
    openOrders,
    latestRows,
    dividends,
    universeProblem,
    waitingOrders,
  ] = await Promise.all([
    loadFundState(db, { today }),
    loadSeatNames(db),
    db
      .select()
      .from(orders)
      .where(eq(orders.status, "open"))
      .orderBy(asc(orders.placedFor), asc(orders.symbol)),
    db
      .select(meetingColumns)
      .from(meetings)
      .orderBy(desc(meetings.date))
      .limit(1),
    loadWaitingDividends(db, { asOf: today }),
    loadUniverseProblem(db),
    db
      .select()
      .from(orders)
      .where(eq(orders.status, "proposed"))
      .orderBy(asc(orders.createdAt)),
  ]);
  const latest = latestRows.at(0);
  const ownOrders =
    latest === undefined
      ? []
      : await db
          .select({
            status: orders.status,
            signoffVerdict: orders.signoffVerdict,
          })
          .from(orders)
          .where(ofMeeting(db, latest.id));
  const approved = ownOrders.filter(
    (order) =>
      order.signoffVerdict === "approve" && order.status !== "cancelled",
  ).length;

  const interruptNote =
    latest?.status === "interrupted"
      ? ((
          await db
            .select({ body: recordEntries.body })
            .from(recordEntries)
            .where(
              and(
                eq(recordEntries.meetingId, latest.id),
                eq(recordEntries.kind, "interrupted"),
              ),
            )
            .orderBy(desc(recordEntries.position))
            .limit(1)
        ).at(0)?.body ?? null)
      : null;

  const unsolvedRows =
    latest === undefined
      ? []
      : await db
          .select({ toSeats: recordEntries.toSeats, body: recordEntries.body })
          .from(recordEntries)
          .where(
            and(
              eq(recordEntries.meetingId, latest.id),
              eq(recordEntries.kind, "unsolved"),
            ),
          )
          .orderBy(asc(recordEntries.position));
  const unsolvedIds = unsolvedRows.flatMap((row) => row.toSeats);
  const roleOf = new Map(
    unsolvedIds.length === 0
      ? []
      : (
          await db
            .select({ id: seats.id, role: seats.role })
            .from(seats)
            .where(inArray(seats.id, unsolvedIds))
        ).map((seat) => [seat.id, seat.role]),
  );
  const unsolved = unsolvedRows.flatMap((row) =>
    row.toSeats.map((seatId) => ({
      seatId,
      role: roleOf.get(seatId) ?? null,
      reason: row.body,
    })),
  );

  const instrumentFor = instrumentOf(state.instruments);
  const needing = ordersNeedingCheck(openOrders, today);
  const pendingIds = new Set(needing.map(({ order }) => order.id));

  const lateFillOf = (order: Order): FillFormOrder | null =>
    order.checkedThrough === null
      ? null
      : fillFormOrder(order, instrumentFor(order.symbol), {
          today,
          prefill: { filledOn: order.checkedThrough },
        });

  const pending = needing.map(({ order, through }): PendingOrderView => ({
    ...orderView(order, instrumentFor(order.symbol)),
    placedFor: order.placedFor,
    from: order.placedFor,
    through,
    noFillThrough: noFillThrough(order, through),
    checkedThrough: order.checkedThrough,
    lateFill: lateFillOf(order),
    prefill: {
      quantity: order.quantity,
      price: order.limitPrice,
      filledOn: through,
    },
  }));

  const outcomeOf = (order: Order): OutcomeOrder | null => {
    const through = answerableThrough(order, today);
    if (through === null) return null;
    return {
      ...orderView(order, instrumentFor(order.symbol)),
      placedFor: order.placedFor,
      from: order.placedFor,
      through,
      noFillThrough: noFillThrough(order, through),
      prefill: {
        quantity: order.quantity,
        price: order.limitPrice,
        filledOn: through,
      },
    };
  };
  const ticket = (order: Order): TicketView => ({
    ...orderView(order, instrumentFor(order.symbol)),
    placedFor: order.placedFor,
    checkedThrough: order.checkedThrough,
    unfilledPlan: order.unfilledPlan,
    rationale: order.rationale,
    signedBy: order.signedBy,
    signoffNote: order.signoffNote,
    value: order.quantity * order.limitPrice,
    commission: commission(order.quantity, order.limitPrice),
    outcome: outcomeOf(order),
    lateFill: lateFillOf(order),
  });
  const notPending = openOrders.filter((order) => !pendingIds.has(order.id));
  const cancelled =
    latest === undefined
      ? []
      : (
          await db
            .select()
            .from(orders)
            .where(
              and(
                eq(orders.cancelInMeetingId, latest.id),
                eq(orders.status, "cancelled"),
              ),
            )
            .orderBy(asc(orders.resolvedAt))
        ).map((order): CancelledOrderView => ({
          ...orderView(order, instrumentFor(order.symbol)),
          reason: order.cancelReason,
          fill: fillFormOrder(order, instrumentFor(order.symbol), {
            today,
            cancelledOn: latest.date,
          }),
        }));

  const held = new Set(
    state.portfolio.positions.map((position) => position.symbol),
  );
  const corrections = new Map<string, ValuationCorrection>();
  for (const [symbol, bars] of state.bars) {
    if (!held.has(symbol)) continue;
    for (const bar of bars) {
      for (const correction of bar.corrections) {
        if (correction.field !== "close") continue;
        corrections.set(correction.correctionId, {
          id: correction.correctionId,
          symbol,
          date: bar.date,
          field: correction.field,
          raw: correction.raw,
          corrected: correction.corrected,
          basis: correction.basis,
          author: correction.author,
        });
      }
    }
  }

  return {
    state,
    seatNames,
    latestMeeting: latest
      ? {
          ...latest,
          waiting: waitingOrders.length,
          approved,
          interruptNote,
          unsolved,
        }
      : null,
    placingMeeting:
      latest !== undefined && latest.date >= today
        ? { id: latest.id, date: latest.date, status: latest.status }
        : null,
    pending,
    tickets: notPending.filter((order) => order.placedFor >= today).map(ticket),
    stillWorking: notPending
      .filter((order) => order.placedFor < today)
      .map(ticket),
    cancelled,
    waiting: waitingOrders.map(meetingOrder),
    splits: state.waitingSplits.map((split) => ({
      ...split,
      name: instrumentFor(split.symbol).name,
    })),
    dividends: dividends.map((dividend) => ({
      ...dividend,
      name: instrumentFor(dividend.symbol).name,
    })),
    corrections: [...corrections.values()].sort(
      (a, b) =>
        b.date.localeCompare(a.date) || a.symbol.localeCompare(b.symbol),
    ),
    universeProblem,
  };
}
