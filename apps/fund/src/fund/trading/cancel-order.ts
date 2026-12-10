import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { tradeLogEntries, orders } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { statusNow } from "../orders/status-now.ts";
import { termsNow } from "../orders/terms-now.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order, Agent } from "../types.ts";
import { agentStatus } from "./agent-status.ts";
import { lockOrder } from "./lock-order.ts";

function nothingToCancel(status: Order["status"]): ServerError {
  return new ServerError(
    409,
    "not_cancellable",
    `The order is ${agentStatus(status)}, so it is no longer live and nothing needs to be done.`,
  );
}

/**
 * The PM cancels an order, and it takes effect at once. The order can come
 * from this team session or an earlier one. A proposal without a sign-off
 * is withdrawn. An open order ends as cancelled in this team session, and
 * the trade log gets a line for it, dated today. An order past its last day
 * has expired, so it is not cancelled.
 */
export async function cancelOrder(
  db: FundDb,
  {
    pm,
    teamSessionId,
    orderId,
    reason,
    language = "zh",
    now = new Date(),
  }: {
    pm: Pick<Agent, "id" | "role">;
    teamSessionId: string;
    orderId: string;
    reason: string;
    language?: ReportLanguage;
    now?: Date;
  },
): Promise<Order> {
  requireRole(pm, "pm", "cancel an order");
  const why = requireText(reason, "reason for the cancellation");
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  return runTransaction(db, async (tx) => {
    await lockOpenTeamSession(tx, teamSessionId);
    const stored = await lockOrder(tx, orderId);
    const terms = await termsNow(tx, stored);
    const order = { ...stored, ...terms };
    const status = statusNow(order, today);
    if (status === "proposed") {
      const [row] = await tx
        .update(orders)
        .set({ status: "withdrawn", resolvedAt: now, statusNote: why })
        .where(eq(orders.id, orderId))
        .returning();
      return { ...row, ...terms };
    }
    if (status !== "open") throw nothingToCancel(status);
    const [row] = await tx
      .update(orders)
      .set({
        status: "cancelled",
        resolvedAt: now,
        statusNote: why,
        cancelInTeamSessionId: teamSessionId,
        cancelReason: why,
      })
      .where(eq(orders.id, orderId))
      .returning();
    await tx.insert(tradeLogEntries).values({
      teamSessionId,
      date: today,
      symbol: order.symbol,
      kind: "cancel_order",
      orderId: order.id,
      summary: tradeLogText(language).cancelled(order),
      rationale: why,
    });
    return { ...row, ...terms };
  });
}
