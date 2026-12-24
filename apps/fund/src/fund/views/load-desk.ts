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
import type { PageReader } from "#src/auth/open-page.ts";
import type { FundDb } from "#src/db/types.ts";
import { symbolsWithCase } from "../decisions/symbols-with-case.ts";
import { cancelDates } from "../desk/cancel-dates.ts";
import { orders } from "../fund-schema.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import type { UnconfirmedSplit } from "../ledger/unconfirmed-splits.ts";
import type { WaitingDividend } from "../ledger/waiting-dividends.ts";
import type { MarketProvider } from "../market/types.ts";
import { reachedDeskWhere } from "../orders/reached-desk.ts";
import { pastLastDay, statusNowIn } from "../orders/status-now.ts";
import { latestStartFailure } from "../team-sessions/latest-start-failure.ts";
import { loadOrderExtras, orderInUnitsNow } from "../trading/get-orders.ts";
import type { Order } from "../types.ts";
import { fillForm, type FillFormOrder } from "./fill-form.ts";
import { loadAgentNames, type AgentNames } from "./load-agent-names.ts";
import {
  loadFundState,
  type FundNow,
  type FundState,
} from "./load-fund-state.ts";
import {
  loadLatestTeamSession,
  type LatestTeamSession,
} from "./load-latest-team-session.ts";
import { loadOutlooks } from "./load-outlooks.ts";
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

/** What waits for the user, besides what the team does. */
export interface TodoView {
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
  /** Dividends that the data says the fund is owed and that the user has not recorded yet, oldest first. One with a pay date is listed from that day on, and one without from its ex-date. */
  dividends: (WaitingDividend & { name: string })[];
  agentNames: AgentNames;
}

export interface DeskView extends TodoView {
  state: FundState;
  latestTeamSession: LatestTeamSession | null;
  /** The runner's latest report of a start that ran no team session. Set only while no team session has begun or resumed after it. */
  startFailure: { reportedAt: Date; reason: string } | null;
}

/** The order without the words of its texts, when the former team wrote it. */
function withoutFormerTeamWords(order: Order): Order {
  return order.archived
    ? {
        ...order,
        rationale: null,
        unfilledPlan: "",
        cancelReason: null,
        statusNote: null,
        signoffNote: null,
      }
    : order;
}

/** What waits for the user on the date `today`: of the whole fund, or only of the stock `symbol`. `fund` is the caller's own read of the fund on that date. The runner, which reads it for the portfolio manager, gets no text of the former team. */
export async function loadTodo(
  db: FundDb,
  fund: Promise<FundNow>,
  {
    provider,
    now,
    today,
    symbol,
    reader,
  }: {
    provider: MarketProvider;
    now: Date;
    today: string;
    symbol?: string;
    reader: PageReader;
  },
): Promise<TodoView> {
  const ofSymbol = symbol === undefined ? undefined : eq(orders.symbol, symbol);
  const readable = (rows: Order[]) =>
    reader === "runner" ? rows.map(withoutFormerTeamWords) : rows;
  const isAsked = (entry: { symbol: string }) =>
    symbol === undefined || entry.symbol === symbol;
  const [
    openOrders,
    expiredRows,
    cancelledRows,
    waitingOrders,
    dividends,
    agentNames,
  ] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(and(statusNowIn(["open"], today), ofSymbol))
      .orderBy(
        sql`coalesce(${orders.signedAt}, ${orders.createdAt}) desc`,
        desc(orders.placedFor),
        asc(orders.symbol),
      )
      .then(readable),
    db
      .select()
      .from(orders)
      .where(
        and(
          inArray(orders.status, ["open", "expired"]),
          reachedDeskWhere(),
          lt(orders.validUntil, today),
          ofSymbol,
        ),
      )
      .orderBy(desc(orders.validUntil), asc(orders.symbol))
      .then(readable),
    db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.status, "cancelled"),
          isNotNull(orders.cancelInTeamSessionId),
          isNull(orders.cancelHandledAt),
          gte(orders.validUntil, today),
          ofSymbol,
        ),
      )
      .orderBy(asc(orders.resolvedAt))
      .then(readable),
    db
      .select()
      .from(orders)
      .where(and(statusNowIn(["proposed"], today), ofSymbol))
      .orderBy(asc(orders.createdAt))
      .then(readable),
    loadWaitingDividends(db, { asOf: today }),
    loadAgentNames(db),
  ]);

  const [state, extras, cancelledOn, cased, outlookOf] = await Promise.all([
    fund,
    loadOrderExtras(
      db,
      [...openOrders, ...expiredRows, ...cancelledRows, ...waitingOrders].map(
        (order) => order.id,
      ),
      { withoutFormerTeamNotes: reader === "runner" },
    ),
    cancelDates(db, cancelledRows),
    symbolsWithCase(
      db,
      [...openOrders, ...expiredRows, ...waitingOrders].map(
        (order) => order.symbol,
      ),
    ),
    fund.then((loaded) =>
      loadOutlooks(db, loaded, [...openOrders, ...waitingOrders], {
        provider,
        now,
      }),
    ),
  ]);
  const instrumentFor = instrumentOf(state.instruments);
  /** The order in today's share units (`orderInUnitsNow`), what the user can do on it, and its open shares. */
  const unitsOf = (stored: Order) => {
    const {
      filledQuantity: filled,
      openQuantity: open,
      ...order
    } = orderInUnitsNow(stored, extras);
    const instrument = instrumentFor(order.symbol);
    const actions: OrderActions = {
      fills: (extras.fillsOf.get(order.id) ?? []).map(
        ({ quantity, price, filledOn }) => ({ quantity, price, filledOn }),
      ),
      filled,
      notes: noteViews(extras.notesOf.get(order.id)),
      fill:
        open === 0
          ? null
          : fillForm(order, instrument, {
              today,
              open,
              cancelledOn: cancelledOn.get(order.id) ?? null,
              recorded: extras.fillIdsOf.get(order.id) ?? [],
            }),
    };
    return {
      order,
      view: { ...orderView(order, instrument), ...actions },
      open,
    };
  };
  const ticket = (stored: Order): TicketView => {
    const { order, view, open } = unitsOf(stored);
    const expired = pastLastDay(order, today) || order.status === "expired";
    return {
      ...view,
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

  return {
    open: openOrders.map(ticket),
    pastLastDay: expiredRows.map(ticket).filter((order) => order.fill !== null),
    cancelled: cancelledRows.map((stored) => ({
      ...unitsOf(stored).view,
      reason: stored.cancelReason,
    })),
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
    splits: state.unconfirmedSplits.filter(isAsked).map((split) => ({
      ...split,
      name: instrumentFor(split.symbol).name,
    })),
    dividends: dividends
      .filter(isAsked)
      .filter(({ payDate }) => payDate === undefined || payDate <= today)
      .map((dividend) => ({
        ...dividend,
        name: instrumentFor(dividend.symbol).name,
      })),
    agentNames,
  };
}

/** What the first page shows: the book, the latest team session, and what waits for the user. */
export async function loadDesk(
  db: FundDb,
  {
    provider,
    reader = "investor",
  }: { provider: MarketProvider; reader?: PageReader },
): Promise<DeskView> {
  const now = new Date();
  const today = marketToday(now);
  const fund = loadFundState(db, { today });
  const [state, todo, latestTeamSession, startFailure] = await Promise.all([
    fund,
    loadTodo(db, fund, { provider, now, today, reader }),
    loadLatestTeamSession(db, today),
    latestStartFailure(db),
  ]);
  return { state, ...todo, latestTeamSession, startFailure };
}
