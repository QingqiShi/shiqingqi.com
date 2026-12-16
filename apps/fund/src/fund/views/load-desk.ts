import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { currentCasesOf } from "../decisions/load-current-cases.ts";
import { cancelDates } from "../desk/cancel-dates.ts";
import { teamSessions, orders, messageLogEntries } from "../fund-schema.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import type { UnconfirmedSplit } from "../ledger/unconfirmed-splits.ts";
import type { WaitingDividend } from "../ledger/waiting-dividends.ts";
import type { MarketProvider } from "../market/types.ts";
import {
  sessionClosing,
  type SessionClosing,
} from "../message-log/session-closing.ts";
import {
  unsolvedAtEnd,
  unsolvedBesidesInterruptedNote,
  type UnsolvedAgent,
} from "../message-log/unsolved-at-end.ts";
import { reachedDeskWhere } from "../orders/reached-desk.ts";
import { pastLastDay, statusNowIn } from "../orders/status-now.ts";
import {
  agentTotals,
  loadSessionExpenses,
} from "../team-expenses/load-session-expenses.ts";
import { latestStartFailure } from "../team-sessions/latest-start-failure.ts";
import { loadOrderExtras, orderInUnitsNow } from "../trading/get-orders.ts";
import type { TeamSession, Order } from "../types.ts";
import { fillForm, type FillFormOrder } from "./fill-form.ts";
import { loadAgentNames, type AgentNames } from "./load-agent-names.ts";
import { loadFundState, type FundState } from "./load-fund-state.ts";
import { loadOutlooks } from "./load-outlooks.ts";
import {
  loadSessionWrites,
  type SessionWrites,
} from "./load-session-writes.ts";
import {
  loadTeamMeetingState,
  type TeamMeetingState,
} from "./load-team-meeting-state.ts";
import {
  teamSessionOrder,
  noteViews,
  type TeamSessionOrder,
  type OrderNoteView,
} from "./load-team-session.ts";
import { marketToday } from "./market-today.ts";
import { orderView, type OrderOutlook, type OrderView } from "./order-view.ts";

/** A fill as an order's card lists it. */
export interface FillView {
  quantity: number;
  price: number;
  filledOn: string;
}

/** What the user can do on an order: record a fill and leave a note. */
export interface OrderActions {
  /** The fills recorded so far, oldest first. */
  fills: FillView[];
  /** The total shares of `fills`. */
  filled: number;
  /** The user's notes on the order, oldest first. */
  notes: OrderNoteView[];
  /** The fill form for the shares still open. Null when no shares are open. */
  fill: FillFormOrder | null;
}

export interface TicketView extends OrderView, OrderActions {
  /** When it went to the trading desk, as an ISO instant: when the PM placed it, or when the risk officer approved an order from before orders went straight to the desk. */
  openedAt: string;
  unfilledPlan: string;
  rationale: string | null;
  /** True when the stock has a case, which says why the fund trades it. */
  hasCase: boolean;
  signedBy: string | null;
  signoffNote: string | null;
  outlook: OrderOutlook;
  /** True when its last day has passed. It is then no longer open at the broker. */
  expired: boolean;
}

/** An order that was open, that the PM cancelled, whose last day has not passed, and that the user has not handled at the broker yet. The user may still have to cancel it there. */
export interface CancelledOrderView extends OrderView, OrderActions {
  reason: string | null;
}

/** The team session that began last, whatever its status. */
export interface LatestTeamSession extends Pick<
  TeamSession,
  "id" | "status" | "openedAt" | "closedAt" | "archived"
> {
  /** It began, resumed or ended today, by the New York date. */
  workedToday: boolean;
  /** Why the team session stopped. Set only while it is interrupted. */
  interruptNote: string | null;
  /** The agents that could not work in the team session's last runner process (`unsolved`), except the portfolio manager when `interruptNote` already gives the reason. */
  unsolvedBesidesNote: UnsolvedAgent[];
  closing: SessionClosing;
  wrote: SessionWrites;
  team: TeamMeetingState;
}

export interface DeskView {
  state: FundState;
  agentNames: AgentNames;
  latestTeamSession: LatestTeamSession | null;
  /** Every open order, the newest to reach the trading desk first. */
  open: TicketView[];
  /** Orders that reached the trading desk, whose last day has passed and that have shares not recorded as filled, the latest last day first. The user can still record a fill that happened before the order ended. */
  pastLastDay: TicketView[];
  /** Every order that was open when the PM cancelled it, in any team session, whose last day has not passed and that the user has not handled, in the order they were cancelled. */
  cancelled: CancelledOrderView[];
  /** The proposals from before orders went straight to the trading desk that are still stored as proposed and whose last day has not passed, oldest first. They can no longer open, and the PM can cancel them. */
  waiting: TeamSessionOrder[];
  /** Splits in the price data that the user has not confirmed, on shares the fund held, oldest first. */
  splits: (UnconfirmedSplit & { name: string })[];
  /** Dividends that the data says the fund is owed and that the user has not recorded yet, oldest first. */
  dividends: (WaitingDividend & { name: string })[];
  /** Each agent's expenses in USD, by agent id: in the latest team session, and in every team session. */
  teamExpenses: {
    latestTeamSession: Record<string, number>;
    toDate: Record<string, number>;
  };
  /** The runner's latest report of a start that ran no team session. Set only while no team session has begun or resumed after it. */
  startFailure: { reportedAt: Date; reason: string } | null;
}

async function loadLatestTeamSession(
  db: FundDb,
  today: string,
): Promise<LatestTeamSession | null> {
  const latest = (
    await db
      .select({
        id: teamSessions.id,
        status: teamSessions.status,
        minutes: teamSessions.minutes,
        openedAt: teamSessions.openedAt,
        closedAt: teamSessions.closedAt,
        archived: teamSessions.archived,
        updatedAt: teamSessions.updatedAt,
      })
      .from(teamSessions)
      .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
      .limit(1)
  ).at(0);
  if (latest === undefined) return null;
  const { updatedAt, minutes, ...session } = latest;
  const [entries, team, wrote] = await Promise.all([
    db
      .select({
        agent: messageLogEntries.agent,
        kind: messageLogEntries.kind,
        toAgents: messageLogEntries.toAgents,
        body: messageLogEntries.body,
      })
      .from(messageLogEntries)
      .where(
        and(
          eq(messageLogEntries.teamSessionId, session.id),
          inArray(messageLogEntries.kind, [
            "unsolved",
            "resumed",
            "interrupted",
            "note",
          ]),
        ),
      )
      .orderBy(asc(messageLogEntries.position)),
    loadTeamMeetingState(db, session),
    loadSessionWrites(db, session.id),
  ]);
  const unsolved = unsolvedAtEnd(entries);
  const pm = team.agents.find((agent) => agent.role === "pm")?.id;
  const interruptNote =
    session.status === "interrupted"
      ? (entries.findLast((entry) => entry.kind === "interrupted")?.body ??
        null)
      : null;
  return {
    ...session,
    workedToday: marketToday(updatedAt) >= today,
    interruptNote,
    unsolvedBesidesNote: unsolvedBesidesInterruptedNote(
      unsolved,
      pm,
      interruptNote,
    ),
    closing: sessionClosing(
      { status: session.status, minutes },
      {
        entries,
        pm,
        pmCouldNotWork: unsolved.some((agent) => agent.agentId === pm),
      },
    ),
    wrote,
    team,
  };
}

/** What the Desk shows: the latest team session, the orders to place and to record fills on, and what waits for the user. */
export async function loadDesk(
  db: FundDb,
  { provider }: { provider: MarketProvider },
): Promise<DeskView> {
  const now = new Date();
  const today = marketToday(now);
  const [
    state,
    agentNames,
    openOrders,
    expiredRows,
    latestTeamSession,
    dividends,
    startFailure,
    waitingOrders,
    sessionExpenses,
  ] = await Promise.all([
    loadFundState(db, { today }),
    loadAgentNames(db),
    db
      .select()
      .from(orders)
      .where(statusNowIn(["open"], today))
      .orderBy(
        sql`coalesce(${orders.signedAt}, ${orders.createdAt}) desc`,
        desc(orders.placedFor),
        asc(orders.symbol),
      ),
    db
      .select()
      .from(orders)
      .where(
        and(
          inArray(orders.status, ["open", "expired"]),
          reachedDeskWhere(),
          lt(orders.validUntil, today),
        ),
      )
      .orderBy(desc(orders.validUntil), asc(orders.symbol)),
    loadLatestTeamSession(db, today),
    loadWaitingDividends(db, { asOf: today }),
    latestStartFailure(db),
    db
      .select()
      .from(orders)
      .where(statusNowIn(["proposed"], today))
      .orderBy(asc(orders.createdAt)),
    loadSessionExpenses(db),
  ]);

  const instrumentFor = instrumentOf(state.instruments);
  const cancelledRows = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.status, "cancelled"),
        isNotNull(orders.cancelInTeamSessionId),
        isNull(orders.cancelHandledAt),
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
  const cased = new Set(
    (
      await currentCasesOf(db, [
        ...new Set(
          [...openOrders, ...expiredRows, ...waitingOrders].map(
            (order) => order.symbol,
          ),
        ),
      ])
    ).keys(),
  );
  const outlookOf = await loadOutlooks(
    db,
    state,
    [...openOrders, ...waitingOrders],
    { provider, now },
  );
  // Each order is in today's share units (`orderInUnitsNow`).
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
              recorded: extras.fillIdsOf.get(order.id) ?? [],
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
      openedAt: (order.signedAt ?? order.createdAt).toISOString(),
      unfilledPlan: order.unfilledPlan,
      rationale: order.rationale,
      hasCase: cased.has(order.symbol),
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

  return {
    state,
    agentNames,
    latestTeamSession,
    teamExpenses: {
      latestTeamSession:
        latestTeamSession === null
          ? {}
          : agentTotals(sessionExpenses, latestTeamSession.id),
      toDate: agentTotals(sessionExpenses),
    },
    open: openOrders.map(ticket),
    pastLastDay: expiredRows.map(ticket).filter((order) => order.fill !== null),
    cancelled,
    waiting: waitingOrders.map((stored) => {
      const order = teamSessionOrder(stored, extras, state.instruments, cased);
      return {
        ...order,
        outlook: outlookOf(
          { ...order, createdAt: stored.createdAt },
          order.quantity,
        ),
      };
    }),
    splits: state.unconfirmedSplits.map((split) => ({
      ...split,
      name: instrumentFor(split.symbol).name,
    })),
    dividends: dividends.map((dividend) => ({
      ...dividend,
      name: instrumentFor(dividend.symbol).name,
    })),
    startFailure,
  };
}
