import { and, asc, eq, inArray, ne } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { currentCasesOf } from "../decisions/load-current-cases.ts";
import { orders, agents, teamSessions } from "../fund-schema.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { MarketProvider } from "../market/types.ts";
import { readMessageLog } from "../message-log/read-message-log.ts";
import {
  sessionClosing,
  type SessionClosing,
} from "../message-log/session-closing.ts";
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
  /** The total value of the recorded fills, and the commission paid on them, in USD. */
  fillsValue: number;
  fillsFee: number;
  /** The user's notes on the order, oldest first. */
  notes: OrderNoteView[];
  /** True when the stock has a case, which says why the fund trades it. */
  hasCase: boolean;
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

/** An entry of a team session's message log, as a page shows it. */
export type MessageLogLine = Pick<
  MessageLogEntry,
  "id" | "position" | "agent" | "kind" | "toAgents" | "toEveryone" | "body"
> & {
  /** The ISO instant at which the server stored it. */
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
    "id" | "date" | "status" | "minutes" | "openedAt" | "archived"
  >;
  /** Why the team session stopped. Set only while it is interrupted. */
  interruptNote: string | null;
  closing: SessionClosing;
  messageLog: MessageLogLine[];
  /** The orders proposed in the team session, oldest first, each with its current status. */
  orders: TeamSessionOrder[];
  /** Orders from earlier team sessions that the portfolio manager cancelled in this team session. */
  cancelled: TeamSessionOrder[];
}

/** An order as the pages show it, in today's share units (`orderInUnitsNow`). */
export function teamSessionOrder(
  stored: Order,
  extras: OrderExtras,
  instruments: readonly Instrument[],
  cased: ReadonlySet<string>,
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
    hasCase: cased.has(order.symbol),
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

/** One team session: its minutes, its message log in order, and its orders with their outcomes. Null when there is no such team session. */
export async function loadTeamSession(
  db: FundDb,
  teamSessionId: string,
  { provider }: { provider: MarketProvider },
): Promise<TeamSessionView | null> {
  const now = new Date();
  const today = marketToday(now);
  try {
    const {
      teamSession,
      entries,
      agents: named,
    } = await readMessageLog(db, {
      teamSessionId,
    });
    const [own, cancelled, instruments, [{ archived }]] = await Promise.all([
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
      db
        .select({ archived: teamSessions.archived })
        .from(teamSessions)
        .where(eq(teamSessions.id, teamSessionId)),
    ]);
    const extras = await loadOrderExtras(
      db,
      [...own, ...cancelled].map((order) => order.id),
    );
    const cased = new Set(
      (
        await currentCasesOf(db, [
          ...new Set([...own, ...cancelled].map((order) => order.symbol)),
        ])
      ).keys(),
    );
    const ownOrders = own.map((order) => ({
      stored: order,
      view: teamSessionOrder(
        orderNow(order, today),
        extras,
        instruments,
        cased,
      ),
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
      teamSession: { ...teamSession, archived },
      closing: sessionClosing(teamSession, {
        entries,
        pm: named.find((agent) => agent.role === "pm")?.id,
        pmCouldNotWork,
      }),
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
        teamSessionOrder(order, extras, instruments, cased),
      ),
    };
  } catch (error) {
    if (error instanceof ServerError) return null;
    throw error;
  }
}
