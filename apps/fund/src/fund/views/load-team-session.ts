import { and, asc, eq, inArray, ne } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { orders, agents } from "../fund-schema.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { MarketProvider } from "../market/types.ts";
import { readMessageLog } from "../message-log/read-message-log.ts";
import { unsolvedAtEnd } from "../message-log/unsolved-at-end.ts";
import { orderNow } from "../orders/status-now.ts";
import { ServerError } from "../server-error.ts";
import {
  loadOrderExtras,
  orderInUnitsNow,
  type DeskNote,
  type OrderExtras,
} from "../trading/get-orders.ts";
import type {
  Instrument,
  TeamSession,
  Order,
  MessageLogEntry,
} from "../types.ts";
import { loadFundState } from "./load-fund-state.ts";
import { loadOutlooks } from "./load-outlooks.ts";
import { marketToday } from "./market-today.ts";
import type { OrderOutlook } from "./order-view.ts";

export type TeamSessionOrder = Pick<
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
  /** The name of the stock. */
  name: string;
  /** The shares recorded as filled. */
  filled: number;
  /** What the recorded fills were worth, and the commission paid on them. USD. */
  fillsValue: number;
  fillsFee: number;
  /** The user's notes on the order, oldest first. */
  notes: OrderNoteView[];
  /** Set while the order can still fill. */
  outlook?: OrderOutlook;
};

/** A note that the user left on an order, as a page shows it. */
export interface OrderNoteView {
  body: string;
  /** An ISO instant. */
  at: string;
}

/** The notes of an order as a page shows them. */
export function noteViews(notes: readonly DeskNote[] = []): OrderNoteView[] {
  return notes.map((note) => ({ body: note.note, at: note.at.toISOString() }));
}

/** An entry of a session's message log, as a page shows it. */
export type MessageLogLine = Pick<
  MessageLogEntry,
  "id" | "position" | "agent" | "kind" | "toAgents" | "toEveryone" | "body"
> & {
  /** The ISO instant at which the site stored it. */
  at: string;
};

export function messageLogLine(entry: MessageLogEntry): MessageLogLine {
  return {
    id: entry.id,
    position: entry.position,
    agent: entry.agent,
    kind: entry.kind,
    toAgents: entry.toAgents,
    toEveryone: entry.toEveryone,
    body: entry.body,
    at: entry.createdAt.toISOString(),
  };
}

export interface TeamSessionView {
  teamSession: Pick<
    TeamSession,
    "id" | "date" | "status" | "minutes" | "openedAt"
  >;
  /** Why the session stopped, while it is interrupted. */
  interruptNote: string | null;
  /** True when the portfolio manager's turns kept failing to the end of the session's last runner process. */
  pmCouldNotWork: boolean;
  messageLog: MessageLogLine[];
  /** The orders proposed in the session, in the order they were proposed, each with its status as it stands now. */
  orders: TeamSessionOrder[];
  /** Earlier orders the portfolio manager cancelled in this session. */
  cancelled: TeamSessionOrder[];
}

/** An order as the pages show it, in the share units of now (`orderInUnitsNow`). */
export function teamSessionOrder(
  stored: Order,
  extras: OrderExtras,
  instruments: readonly Instrument[],
): TeamSessionOrder {
  const order = orderInUnitsNow(stored, extras);
  const orderFills = extras.fillsOf.get(stored.id) ?? [];
  return {
    name: instrumentOf(instruments)(order.symbol).name,
    filled: order.filledQuantity,
    fillsValue: orderFills.reduce(
      (sum, fill) => sum + fill.quantity * fill.price,
      0,
    ),
    fillsFee: orderFills.reduce((sum, fill) => sum + fill.fee, 0),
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

function canFill(order: Pick<TeamSessionOrder, "status">): boolean {
  return order.status === "proposed" || order.status === "open";
}

/** One session: its minutes, its message log in order and its orders with their outcome; null when there is no such session. */
export async function loadTeamSession(
  db: FundDb,
  teamSessionId: string,
  { provider }: { provider: MarketProvider },
): Promise<TeamSessionView | null> {
  const now = new Date();
  const today = marketToday(now);
  try {
    const { teamSession, entries } = await readMessageLog(db, {
      teamSessionId,
    });
    const [own, cancelled, instruments] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(eq(orders.teamSessionId, teamSessionId))
        .orderBy(asc(orders.createdAt)),
      db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.cancelInTeamSessionId, teamSessionId),
            ne(orders.teamSessionId, teamSessionId),
          ),
        )
        .orderBy(asc(orders.createdAt)),
      getInstruments(db),
    ]);
    const extras = await loadOrderExtras(
      db,
      [...own, ...cancelled].map((order) => order.id),
    );
    const ownOrders = own.map((order) => ({
      stored: order,
      view: teamSessionOrder(orderNow(order, today), extras, instruments),
    }));
    const fillable = ownOrders.filter(({ view }) => canFill(view));
    const outlookOf =
      fillable.length === 0
        ? null
        : await loadOutlooks(
            db,
            await loadFundState(db, { today }),
            fillable.map(({ stored }) => stored),
            { provider, now },
          );
    const unsolvedIds = unsolvedAtEnd(entries).map((agent) => agent.agentId);
    const pmCouldNotWork =
      unsolvedIds.length > 0 &&
      (
        await db
          .select({ id: agents.id })
          .from(agents)
          .where(and(inArray(agents.id, unsolvedIds), eq(agents.role, "pm")))
          .limit(1)
      ).length > 0;
    return {
      teamSession,
      pmCouldNotWork,
      interruptNote:
        teamSession.status === "interrupted"
          ? (entries.findLast((entry) => entry.kind === "interrupted")?.body ??
            null)
          : null,
      messageLog: entries.map(messageLogLine),
      orders: ownOrders.map(({ stored, view }) =>
        canFill(view)
          ? {
              ...view,
              outlook: outlookOf?.(
                { ...view, createdAt: stored.createdAt },
                view.quantity - view.filled,
              ),
            }
          : view,
      ),
      cancelled: cancelled.map((order) =>
        teamSessionOrder(order, extras, instruments),
      ),
    };
  } catch (error) {
    if (error instanceof ServerError) return null;
    throw error;
  }
}
