import { runTransaction } from "@tuja/server-db/run-transaction";
import { asc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions, orders } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import {
  appendToMessageLog,
  SERVER_SPEAKER,
} from "../message-log/append-to-message-log.ts";
import {
  recordUnsolved,
  type UnsolvedAgent,
} from "../message-log/unsolved-at-end.ts";
import { orderNow } from "../orders/status-now.ts";
import { requireText } from "../server-error.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import {
  loadOrderExtras,
  ofTeamSession,
  orderInUnitsNow,
} from "../trading/get-orders.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { TeamSession, Order } from "../types.ts";
import { lockOpenTeamSession } from "./lock-team-session.ts";

type OrderLine = Pick<
  Order,
  "id" | "symbol" | "side" | "quantity" | "limitPrice" | "validUntil"
>;

export interface ClosedTeamSession {
  teamSession: Pick<TeamSession, "id" | "date" | "status">;
  /** Orders that the risk officer approved in this session and that are still open. */
  live: OrderLine[];
  /** Orders proposed in this session or an earlier one that the risk officer has not signed off yet. */
  waiting: OrderLine[];
  /** Orders that the risk officer vetoed in this session. */
  vetoed: OrderLine[];
  /** Orders from this session or an earlier one that the PM cancelled in this session. They were open when cancelled. */
  cancelled: OrderLine[];
}

function orderLine(order: Order): OrderLine {
  return {
    id: order.id,
    symbol: order.symbol,
    side: order.side,
    quantity: order.quantity,
    limitPrice: order.limitPrice,
    validUntil: order.validUntil,
  };
}

/**
 * Ends the team session in one transaction. Decisions took effect when they
 * were made: an approval opened its order, and a veto or a cancellation
 * ended its order, each with its line in the trade log. A proposal without a
 * sign-off stays as it is and waits for the risk officer in a later session,
 * until it is signed off, withdrawn or past its last day. Each agent in
 * `unsolved` is added to the message log as an entry of kind `unsolved`,
 * addressed to that agent, with the runner's reason.
 */
export async function closeTeamSession(
  db: FundDb,
  teamSessionId: string,
  {
    minutes,
    usage = null,
    unsolved = [],
    language = "zh",
    now = new Date(),
  }: {
    /** The portfolio manager's minutes file; null when it wrote none. */
    minutes: string | null;
    usage?: unknown;
    unsolved?: readonly UnsolvedAgent[];
    language?: ReportLanguage;
    now?: Date;
  },
): Promise<ClosedTeamSession> {
  const { say } = tradeLogText(language);
  const finalMinutes =
    minutes === null
      ? null
      : requireText(minutes, "minutes of the team session");
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  return runTransaction(db, async (tx) => {
    const teamSession = await lockOpenTeamSession(tx, teamSessionId);
    const own = (
      await tx
        .select()
        .from(orders)
        .where(ofTeamSession(tx, teamSessionId, today))
        .orderBy(asc(orders.createdAt))
    ).map((order) => orderNow(order, today));
    const cancelled = await tx
      .select()
      .from(orders)
      .where(eq(orders.cancelInTeamSessionId, teamSessionId))
      .orderBy(asc(orders.resolvedAt));
    const extras = await loadOrderExtras(
      tx,
      [...own, ...cancelled].map((order) => order.id),
    );
    const line = (order: Order) => orderLine(orderInUnitsNow(order, extras));

    const result: ClosedTeamSession = {
      teamSession: {
        id: teamSession.id,
        date: teamSession.date,
        status: "closed",
      },
      live: own.filter((order) => order.status === "open").map(line),
      waiting: own.filter((order) => order.status === "proposed").map(line),
      vetoed: own.filter((order) => order.status === "vetoed").map(line),
      cancelled: cancelled.map(line),
    };

    await tx
      .update(teamSessions)
      .set({
        status: "closed",
        minutes: finalMinutes,
        usage,
        closedAt: now,
        updatedAt: now,
      })
      .where(eq(teamSessions.id, teamSessionId));
    await recordUnsolved(tx, teamSessionId, unsolved);
    await appendToMessageLog(tx, teamSessionId, {
      agent: SERVER_SPEAKER,
      kind: "closed",
      body: say(
        `The session ended. Open orders: ${String(result.live.length)}. Waiting for the risk officer's sign-off: ${String(result.waiting.length)}. Vetoed: ${String(result.vetoed.length)}. Cancelled: ${String(result.cancelled.length)}.`,
        `本次工作结束。开着的订单 ${String(result.live.length)} 笔；等风控签字 ${String(result.waiting.length)} 笔；被否决 ${String(result.vetoed.length)} 笔；撤单 ${String(result.cancelled.length)} 笔。`,
      ),
    });
    return result;
  });
}
