import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { journalEntries, orders } from "../fund-schema.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { lockOpenMeeting } from "../meetings/lock-meeting.ts";
import { PlatformError, requireText } from "../platform-error.ts";
import { requireRole } from "../seats/require-role.ts";
import type { Order, Seat } from "../types.ts";
import { lockOrder } from "./lock-order.ts";
import { seatStatus } from "./seat-status.ts";

function nothingToCancel(order: Order): PlatformError {
  return new PlatformError(
    409,
    "not_cancellable",
    order.status === "proposed"
      ? "The order was proposed on an earlier day that was never finished, so it never went live and nothing needs to be done."
      : `The order is ${seatStatus(order.status)}, so it is no longer live and nothing needs to be done.`,
  );
}

/**
 * The PM cancels an order, at once. A proposal of this meeting with no
 * sign-off is withdrawn. An open order, of this meeting or an earlier one,
 * ends cancelled in this meeting, with its line in the trade log.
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
  return runTransaction(db, async (tx) => {
    const meeting = await lockOpenMeeting(tx, meetingId);
    const order = await lockOrder(tx, orderId);
    if (order.status === "proposed" && order.meetingId === meetingId) {
      const [row] = await tx
        .update(orders)
        .set({ status: "withdrawn", resolvedAt: now, statusNote: why })
        .where(eq(orders.id, orderId))
        .returning();
      return row;
    }
    if (order.status !== "open") throw nothingToCancel(order);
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
    await tx.insert(journalEntries).values({
      meetingId,
      date: meeting.date,
      symbol: order.symbol,
      kind: "cancel_order",
      orderId: order.id,
      summary: journalText(language).cancelled(order),
      rationale: why,
    });
    return row;
  });
}
