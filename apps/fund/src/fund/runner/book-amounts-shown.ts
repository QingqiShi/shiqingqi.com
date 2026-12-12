import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { getStatus } from "../book/get-status.ts";
import { idealPortfolios } from "../decisions/decisions-schema.ts";
import type { SessionWork, WorkOrder } from "../message-log/session-work.ts";
import { agentStatus } from "../trading/agent-status.ts";
import type { AgentOrder } from "../trading/get-orders.ts";
import type { TradeLogEntryWithFee } from "../trading/get-trade-log.ts";
import type { Order, TeamSession } from "../types.ts";

/** The line in each answer that leaves the amounts out. */
export const WITHHELD_LINE =
  "The fund's shares, values, costs and weights in each stock, and the text of orders and trade log lines, appear once the portfolio manager writes this session's ideal portfolio.";

/**
 * True when the answers may show the fund's shares, values, costs and
 * weights in each stock: the call names no team session, or the team
 * session has its ideal portfolio. Until then the portfolio manager writes
 * the ideal portfolio without the current weights in view.
 */
export async function bookAmountsShown(
  db: FundDb,
  teamSession: Pick<TeamSession, "id"> | null,
): Promise<boolean> {
  if (teamSession === null) return true;
  const written = await db
    .select({ id: idealPortfolios.id })
    .from(idealPortfolios)
    .where(eq(idealPortfolios.teamSessionId, teamSession.id));
  return written.length > 0;
}

/** An order with no shares, values or text: what it is for, its terms other than its size, and where it stands. */
export function withheldOrder(
  order: Pick<
    Order,
    | "id"
    | "teamSessionId"
    | "symbol"
    | "side"
    | "limitPrice"
    | "placedFor"
    | "validUntil"
    | "status"
    | "signedBy"
    | "signoffVerdict"
    | "createdAt"
    | "resolvedAt"
  >,
) {
  return {
    id: order.id,
    teamSessionId: order.teamSessionId,
    symbol: order.symbol,
    side: order.side,
    limitPrice: order.limitPrice,
    placedFor: order.placedFor,
    validUntil: order.validUntil,
    status: order.status,
    signedBy: order.signedBy,
    signoffVerdict: order.signoffVerdict,
    createdAt: order.createdAt,
    resolvedAt: order.resolvedAt,
  };
}

export function withheldOrders(orders: readonly AgentOrder[]) {
  return { orders: orders.map(withheldOrder), withheld: WITHHELD_LINE };
}

/** `getStatus` with only the totals and the symbols the fund holds. */
export function withheldStatus(status: Awaited<ReturnType<typeof getStatus>>) {
  return {
    date: status.date,
    nav: status.nav,
    navAsOfClose: status.navAsOfClose,
    cash: status.cash,
    teamExpenses: status.teamExpenses,
    netValue: status.netValue,
    startedOn: status.startedOn,
    returnSinceStartPct: status.returnSinceStartPct,
    sp500ReturnSinceStartPct: status.sp500ReturnSinceStartPct,
    positions: status.positions.map((position) => ({
      symbol: position.symbol,
    })),
    unconfirmedSplits: status.unconfirmedSplits.map((split) => ({
      symbol: split.symbol,
      date: split.date,
      ratio: split.ratio,
    })),
    orders: status.orders.map((order) => ({
      id: order.id,
      symbol: order.symbol,
      side: order.side,
      limitPrice: order.limitPrice,
      validUntil: order.validUntil,
      status: order.status,
      riskOfficer: order.riskOfficer,
    })),
    notesFromTheTradingDeskSincePreviousSession:
      status.notesFromTheTradingDeskSincePreviousSession,
    notesFromTheInvestorSincePreviousSession:
      status.notesFromTheInvestorSincePreviousSession,
    reminders: status.reminders,
    withheld: WITHHELD_LINE,
  };
}

/** Trade log lines with only what happened, to which stock and when. */
export function withheldTradeLog(entries: readonly TradeLogEntryWithFee[]) {
  return {
    entries: entries.map((entry) => ({
      id: entry.id,
      teamSessionId: entry.teamSessionId,
      date: entry.date,
      symbol: entry.symbol,
      kind: entry.kind,
      orderId: entry.orderId,
      createdAt: entry.createdAt,
    })),
    withheld: WITHHELD_LINE,
  };
}

function withheldWorkOrder(order: WorkOrder) {
  return {
    id: order.id,
    symbol: order.symbol,
    side: order.side,
    limitPrice: order.limitPrice,
    status: order.status,
  };
}

/** `sessionWork` with no shares in its orders. */
export function withheldWork(work: SessionWork) {
  return {
    ...work,
    proposed: work.proposed.map(withheldWorkOrder),
    cancelled: work.cancelled.map(withheldWorkOrder),
    signedOff: work.signedOff.map((order) => ({
      ...withheldWorkOrder(order),
      verdict: order.verdict,
    })),
    withheld: WITHHELD_LINE,
  };
}

/** An order that `cancel_order` or `sign_off` returns, with its status as the agents read it. */
export function withheldActedOrder(order: Order) {
  return {
    ...withheldOrder(order),
    status: agentStatus(order.status),
    withheld: WITHHELD_LINE,
  };
}
