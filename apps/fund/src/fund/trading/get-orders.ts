import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  lt,
  or,
  type SQL,
} from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, tradeLogEntries, orderNotes, orders } from "../fund-schema.ts";
import { commission } from "../ledger/commission.ts";
import { loadConfirmedSplits } from "../ledger/load-confirmed-splits.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { inUnitsNow, type UnitsOrder } from "../orders/order-units.ts";
import { orderNow, statusNowIn } from "../orders/status-now.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Fill, Order } from "../types.ts";

export interface OrderFilter {
  /** The statuses as of now: an order past its last day counts as `expired`. */
  status?: readonly Order["status"][];
  teamSessionId?: string;
  /** The open orders that the PM cancelled in that team session. */
  cancelledIn?: string;
  /** The proposals withdrawn from `from` until `before`. A withdrawal records only its time, not the team session. */
  withdrawnBetween?: { from: Date; before?: Date };
  symbol?: string;
}

/**
 * The orders of a team session: the orders placed in it, the orders from
 * earlier team sessions that the former risk officer decided in it, and
 * every order from any team session that is still stored as proposed on
 * `today`.
 */
export function ofTeamSession(
  db: FundDb,
  teamSessionId: string,
  today: string,
): SQL | undefined {
  return or(
    eq(orders.teamSessionId, teamSessionId),
    statusNowIn(["proposed"], today),
    inArray(
      orders.id,
      db
        .select({ id: tradeLogEntries.orderId })
        .from(tradeLogEntries)
        .where(
          and(
            eq(tradeLogEntries.teamSessionId, teamSessionId),
            inArray(tradeLogEntries.kind, ["buy", "sell", "vetoed"]),
          ),
        ),
    ),
  );
}

/** A note that the trading desk left on an order. */
export interface DeskNote {
  note: string;
  /** When it was left. */
  at: Date;
}

/** An order as an agent reads it, with its trading costs. USD. */
/** The fields that the agent never sees: the risk officer's sign-off, which only orders of the former team have, and when the user handled a cancel at the broker. */
type HiddenField =
  | "signedBy"
  | "signedAt"
  | "signoffVerdict"
  | "signoffNote"
  | "cancelHandledAt";

/** An order without the hidden fields: the order as the portfolio manager sees it. */
export function withoutHiddenFields<T extends Order>(
  order: T,
): Omit<T, HiddenField> {
  const {
    signedBy: _signedBy,
    signedAt: _signedAt,
    signoffVerdict: _signoffVerdict,
    signoffNote: _signoffNote,
    cancelHandledAt: _cancelHandledAt,
    ...rest
  } = order;
  return rest;
}

export type AgentOrder = Omit<Order, HiddenField> & {
  /** For a proposed or open order: the commission if all of it fills at the limit. */
  estimatedCommission: number | null;
  /** Every fill recorded, oldest first, each with the commission paid. An order with no fill recorded did not fill. */
  fills: Pick<Fill, "quantity" | "price" | "fee" | "filledOn">[];
  /** The shares filled, in the current share units. Each fill in `fills` is in the share units of its own date. */
  filledQuantity: number;
  /** Each note from the trading desk on the order, oldest first. */
  notesFromTheTradingDesk: DeskNote[];
};

export function withEstimatedCommission<T extends Order>(
  order: T,
): T & Pick<AgentOrder, "estimatedCommission"> {
  return {
    ...order,
    estimatedCommission:
      order.status === "proposed" || order.status === "open"
        ? commission(order.quantity, order.limitPrice)
        : null,
  };
}

/** Orders, newest first, each with its status as it stands now, for an agent: without the trading desk's notes of the former team or on its orders. */
export async function getOrders(
  db: FundDb,
  {
    status,
    teamSessionId,
    cancelledIn,
    withdrawnBetween,
    symbol,
  }: OrderFilter = {},
  { now = new Date() }: { now?: Date } = {},
): Promise<AgentOrder[]> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const conditions: (SQL | undefined)[] = [];
  if (status !== undefined && status.length > 0) {
    conditions.push(statusNowIn(status, today));
  }
  if (teamSessionId !== undefined)
    conditions.push(eq(orders.teamSessionId, teamSessionId));
  if (cancelledIn !== undefined) {
    conditions.push(eq(orders.cancelInTeamSessionId, cancelledIn));
  }
  if (withdrawnBetween !== undefined) {
    const { from, before } = withdrawnBetween;
    conditions.push(
      eq(orders.status, "withdrawn"),
      gte(orders.resolvedAt, from),
      before === undefined ? undefined : lt(orders.resolvedAt, before),
    );
  }
  if (symbol !== undefined) conditions.push(eq(orders.symbol, symbol));
  const rows = (
    await db
      .select()
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.createdAt))
  ).map((order) => orderNow(order, today));
  const extras = await loadOrderExtras(
    db,
    rows.map((order) => order.id),
    { withoutFormerTeamNotes: true },
  );
  return rows.map((stored) => {
    const { filledQuantity, ...order } = orderInUnitsNow(stored, extras);
    return {
      ...withoutHiddenFields(withEstimatedCommission(order)),
      fills: extras.fillsOf.get(order.id) ?? [],
      filledQuantity,
      notesFromTheTradingDesk: stored.archived
        ? []
        : (extras.notesOf.get(order.id) ?? []),
    };
  });
}

/** What `loadOrderExtras` returns. */
export interface OrderExtras {
  fillsOf: Map<string, AgentOrder["fills"]>;
  /** The ids of each order's fills, which a fill form sends back (`FillFormOrder.recorded`). */
  fillIdsOf: Map<string, string[]>;
  notesOf: Map<string, DeskNote[]>;
  /** The splits the user confirmed, which `orderInUnitsNow` uses to convert an order into the current share units. */
  splits: LedgerSplit[];
}

/**
 * The order with its quantity and limit price in the current share units,
 * adjusted as a broker adjusts it for the splits that the user confirmed
 * since its proposal. It also gives the shares filled and open in those
 * units (`orderUnits`).
 */
export function orderInUnitsNow<T extends UnitsOrder & { id: string }>(
  order: T,
  extras: OrderExtras,
): T & { filledQuantity: number; openQuantity: number } {
  return inUnitsNow(order, extras.fillsOf.get(order.id) ?? [], extras.splits);
}

/** The fills and the trading desk's notes for each order in `ids`, oldest first and keyed by order id, plus the confirmed splits. */
export async function loadOrderExtras(
  db: FundDb,
  ids: readonly string[],
  { withoutFormerTeamNotes = false } = {},
): Promise<OrderExtras> {
  const fillsOf = new Map<string, AgentOrder["fills"]>();
  const fillIdsOf = new Map<string, string[]>();
  const notesOf = new Map<string, DeskNote[]>();
  if (ids.length === 0) return { fillsOf, fillIdsOf, notesOf, splits: [] };
  const [fillRows, noteRows, splits] = await Promise.all([
    db
      .select()
      .from(fills)
      .where(inArray(fills.orderId, [...ids]))
      .orderBy(asc(fills.filledOn), asc(fills.createdAt)),
    db
      .select()
      .from(orderNotes)
      .where(
        and(
          inArray(orderNotes.orderId, [...ids]),
          withoutFormerTeamNotes ? eq(orderNotes.archived, false) : undefined,
        ),
      )
      .orderBy(asc(orderNotes.createdAt)),
    loadConfirmedSplits(db),
  ]);
  for (const fill of fillRows) {
    fillsOf.set(fill.orderId, [
      ...(fillsOf.get(fill.orderId) ?? []),
      {
        quantity: fill.quantity,
        price: fill.price,
        fee: fill.fee,
        filledOn: fill.filledOn,
      },
    ]);
    fillIdsOf.set(fill.orderId, [
      ...(fillIdsOf.get(fill.orderId) ?? []),
      fill.id,
    ]);
  }
  for (const row of noteRows) {
    notesOf.set(row.orderId, [
      ...(notesOf.get(row.orderId) ?? []),
      { note: row.body, at: row.createdAt },
    ]);
  }
  return { fillsOf, fillIdsOf, notesOf, splits };
}
