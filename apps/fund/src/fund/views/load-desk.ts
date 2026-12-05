import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  sql,
} from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import type { JsonValue } from "../corrections/correction-fields.ts";
import { cancelDates } from "../desk/cancel-dates.ts";
import { meetings, orders, recordEntries } from "../fund-schema.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import type { WaitingDividend } from "../ledger/waiting-dividends.ts";
import type { WaitingSplit } from "../ledger/waiting-splits.ts";
import type { MarketProvider } from "../market/types.ts";
import { latestStartFailure } from "../meetings/latest-start-failure.ts";
import { pastLastDay, statusNowIn } from "../orders/status-now.ts";
import { unsolvedAtEnd, type UnsolvedSeat } from "../record/unsolved-at-end.ts";
import { loadOrderExtras, orderInUnitsNow } from "../trading/get-orders.ts";
import type { Meeting, Order } from "../types.ts";
import { fillForm, type FillFormOrder } from "./fill-form.ts";
import { loadFundState, type FundState } from "./load-fund-state.ts";
import {
  meetingOrder,
  noteViews,
  type MeetingOrder,
  type OrderNoteView,
} from "./load-meeting.ts";
import { loadOutlooks } from "./load-outlooks.ts";
import { loadSeatNames, type SeatNames } from "./load-seat-names.ts";
import { loadTeamRoom, type TeamRoom } from "./load-team-room.ts";
import { marketToday } from "./market-today.ts";
import { orderView, type OrderOutlook, type OrderView } from "./order-view.ts";

/** A fill of an order as a card lists it. */
export interface FillView {
  quantity: number;
  price: number;
  filledOn: string;
}

/** What the owner can do about an order: record a fill and leave a note. */
export interface OrderActions {
  /** The fills recorded so far, oldest first. */
  fills: FillView[];
  /** The shares of `fills`. */
  filled: number;
  /** The owner's notes on the order, oldest first. */
  notes: OrderNoteView[];
  /** The fill form, for the shares still open; null when none are. */
  fill: FillFormOrder | null;
}

export interface TicketView extends OrderView, OrderActions {
  /** When the risk officer approved it, an ISO instant; null when that was not stored. */
  approvedAt: string | null;
  unfilledPlan: string;
  rationale: string;
  signedBy: string | null;
  signoffNote: string | null;
  outlook: OrderOutlook;
  /** Its last day has passed: it no longer works at the broker. */
  expired: boolean;
}

/** An order that was live and that the PM cancelled, whose last day has not passed: the owner may still have to take it off at the broker. */
export interface CancelledOrderView extends OrderView, OrderActions {
  reason: string | null;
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

/** The session that began last, of any status. */
export interface LatestMeeting extends Pick<
  Meeting,
  "id" | "status" | "minutes" | "openedAt" | "closedAt"
> {
  /** It began, was carried on or ended today in New York. */
  workedToday: boolean;
  /** Why the meeting stopped, while it is interrupted. */
  interruptNote: string | null;
  /** The seats that could not work in its last run and were still down when that run ended, as the runner said. */
  unsolved: UnsolvedSeat[];
  /** The portfolio manager is one of `unsolved`. */
  pmCouldNotWork: boolean;
  team: TeamRoom;
}

export interface DeskView {
  state: FundState;
  seatNames: SeatNames;
  latestMeeting: LatestMeeting | null;
  /** Every open order, newest approval first. */
  open: TicketView[];
  /** Approved orders whose last day passed with shares not recorded as filled, newest last day first: a fill made before the end can still be recorded. */
  pastLastDay: TicketView[];
  /** Every order that was live when the PM cancelled it, in any session, and whose last day has not passed, in the order cancelled. */
  cancelled: CancelledOrderView[];
  /** The proposals of any session that still wait for the risk officer's sign-off, oldest first. */
  waiting: MeetingOrder[];
  /** Splits of the data on shares the fund held, oldest first, that wait for the owner's confirmation. */
  splits: (WaitingSplit & { name: string })[];
  /** Dividends the data says the fund is owed, oldest first, that wait for the owner's record. */
  dividends: (WaitingDividend & { name: string })[];
  corrections: ValuationCorrection[];
  /** The runner's latest report of a start that made no session, while no session has begun or been carried on after it. */
  startFailure: { reportedAt: Date; reason: string } | null;
}

async function loadLatestMeeting(
  db: FundDb,
  today: string,
): Promise<LatestMeeting | null> {
  const latest = (
    await db
      .select({
        id: meetings.id,
        status: meetings.status,
        minutes: meetings.minutes,
        openedAt: meetings.openedAt,
        closedAt: meetings.closedAt,
        updatedAt: meetings.updatedAt,
      })
      .from(meetings)
      .orderBy(desc(meetings.openedAt), desc(meetings.id))
      .limit(1)
  ).at(0);
  if (latest === undefined) return null;
  const { updatedAt, ...session } = latest;
  const [entries, team] = await Promise.all([
    db
      .select({
        kind: recordEntries.kind,
        toSeats: recordEntries.toSeats,
        body: recordEntries.body,
      })
      .from(recordEntries)
      .where(
        and(
          eq(recordEntries.meetingId, session.id),
          inArray(recordEntries.kind, ["unsolved", "resumed", "interrupted"]),
        ),
      )
      .orderBy(asc(recordEntries.position)),
    loadTeamRoom(db, session),
  ]);
  const unsolved = unsolvedAtEnd(entries);
  const pm = team.seats.find((seat) => seat.role === "pm")?.id;
  return {
    ...session,
    workedToday: marketToday(updatedAt) >= today,
    interruptNote:
      session.status === "interrupted"
        ? (entries.findLast((entry) => entry.kind === "interrupted")?.body ??
          null)
        : null,
    unsolved,
    pmCouldNotWork: unsolved.some((seat) => seat.seatId === pm),
    team,
  };
}

/** What the Desk shows: the latest session, the orders to place and to record fills on, and what waits for the owner. */
export async function loadDesk(
  db: FundDb,
  { provider }: { provider: MarketProvider },
): Promise<DeskView> {
  const now = new Date();
  const today = marketToday(now);
  const [
    state,
    seatNames,
    openOrders,
    expiredRows,
    latestMeeting,
    dividends,
    startFailure,
    waitingOrders,
  ] = await Promise.all([
    loadFundState(db, { today }),
    loadSeatNames(db),
    db
      .select()
      .from(orders)
      .where(statusNowIn(["open"], today))
      .orderBy(
        sql`${orders.signedAt} desc nulls last`,
        desc(orders.placedFor),
        asc(orders.symbol),
      ),
    db
      .select()
      .from(orders)
      .where(
        and(
          inArray(orders.status, ["open", "expired"]),
          eq(orders.signoffVerdict, "approve"),
          lt(orders.validUntil, today),
        ),
      )
      .orderBy(desc(orders.validUntil), asc(orders.symbol)),
    loadLatestMeeting(db, today),
    loadWaitingDividends(db, { asOf: today }),
    latestStartFailure(db),
    db
      .select()
      .from(orders)
      .where(statusNowIn(["proposed"], today))
      .orderBy(asc(orders.createdAt)),
  ]);

  const instrumentFor = instrumentOf(state.instruments);
  const cancelledRows = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.status, "cancelled"),
        isNotNull(orders.cancelInMeetingId),
        gte(orders.validUntil, today),
      ),
    )
    .orderBy(asc(orders.resolvedAt));
  const extras = await loadOrderExtras(
    db,
    [...openOrders, ...expiredRows, ...cancelledRows, ...waitingOrders].map(
      (order) => order.id,
    ),
  );
  const cancelledOn = await cancelDates(db, cancelledRows);
  const outlookOf = await loadOutlooks(
    db,
    state,
    [...openOrders, ...waitingOrders],
    { provider, now },
  );
  // Each order reads in the share units of now (`orderInUnitsNow`).
  const inUnits = (stored: Order): Order => {
    const { filledQuantity, openQuantity, ...order } = orderInUnitsNow(
      stored,
      extras,
    );
    return order;
  };
  const actionsOf = (stored: Order): OrderActions & { open: number } => {
    const orderFills = extras.fillsOf.get(stored.id) ?? [];
    const {
      filledQuantity: filled,
      openQuantity: open,
      ...order
    } = orderInUnitsNow(stored, extras);
    return {
      fills: orderFills.map(({ quantity, price, filledOn }) => ({
        quantity,
        price,
        filledOn,
      })),
      filled,
      notes: noteViews(extras.notesOf.get(order.id)),
      open,
      fill:
        open === 0
          ? null
          : fillForm(order, instrumentFor(order.symbol), {
              today,
              open,
              cancelledOn: cancelledOn.get(order.id) ?? null,
            }),
    };
  };
  const ticket = (stored: Order): TicketView => {
    const order = inUnits(stored);
    const { open, ...actions } = actionsOf(stored);
    const expired = pastLastDay(order, today) || order.status === "expired";
    return {
      ...orderView(order, instrumentFor(order.symbol)),
      ...actions,
      approvedAt: order.signedAt?.toISOString() ?? null,
      unfilledPlan: order.unfilledPlan,
      rationale: order.rationale,
      signedBy: order.signedBy,
      signoffNote: order.signoffNote,
      outlook: expired ? { last: null, after: null } : outlookOf(order, open),
      expired,
    };
  };
  const cancelled = cancelledRows.map((order): CancelledOrderView => {
    const { open: _open, ...actions } = actionsOf(order);
    return {
      ...orderView(inUnits(order), instrumentFor(order.symbol)),
      ...actions,
      reason: order.cancelReason,
    };
  });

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
    latestMeeting,
    open: openOrders.map(ticket),
    pastLastDay: expiredRows.map(ticket).filter((order) => order.fill !== null),
    cancelled,
    waiting: waitingOrders.map((stored) => {
      const order = meetingOrder(stored, extras, state.instruments);
      return {
        ...order,
        outlook: outlookOf(
          { ...order, createdAt: stored.createdAt },
          order.quantity,
        ),
      };
    }),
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
    startFailure,
  };
}
