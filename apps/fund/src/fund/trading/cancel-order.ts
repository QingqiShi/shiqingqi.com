import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { tradeLogEntries, orders } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { lockOpenMeeting } from "../meetings/lock-meeting.ts";
import { statusNow } from "../orders/status-now.ts";
import { termsNow } from "../orders/terms-now.ts";
import { PlatformError, requireText } from "../platform-error.ts";
import { requireRole } from "../seats/require-role.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order, Seat } from "../types.ts";
import { lockOrder } from "./lock-order.ts";
import { seatStatus } from "./seat-status.ts";

function nothingToCancel(status: Order["status"]): PlatformError {
  return new PlatformError(
    409,
    "not_cancellable",
    `The order is ${seatStatus(status)}, so it is no longer live and nothing needs to be done.`,
  );
}

/**
 * The PM cancels an order, at once. A proposal with no sign-off, of this
 * session or an earlier one, is withdrawn. An open order, of this session
 * or an earlier one, ends cancelled in this session, with its line in the
 * trade log, dated today. An order past its last day has expired and is
 * not cancelled.
 */
export async function cancelOrder(
  db: FundDb,
  {
    pm,
    meetingId,
    orderId,
    reason,
    language = "zh",
    now = new Date(),
  }: {
    pm: Pick<Seat, "id" | "role">;
    meetingId: string;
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
    await lockOpenMeeting(tx, meetingId);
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
        cancelInMeetingId: meetingId,
        cancelReason: why,
      })
      .where(eq(orders.id, orderId))
      .returning();
    await tx.insert(tradeLogEntries).values({
      meetingId,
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
