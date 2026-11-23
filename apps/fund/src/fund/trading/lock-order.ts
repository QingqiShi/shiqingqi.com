import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { PlatformError } from "../platform-error.ts";
import type { Order } from "../types.ts";
import { seatStatus } from "./seat-status.ts";

/** Locks the order row until the transaction ends. */
export async function lockOrder(tx: FundDb, orderId: string): Promise<Order> {
  const order = (
    await tx.select().from(orders).where(eq(orders.id, orderId)).for("update")
  ).at(0);
  if (!order) {
    throw new PlatformError(
      404,
      "no_such_order",
      "There is no order with this id. get_status lists the open orders and the orders proposed today.",
    );
  }
  return order;
}

export function requireProposedHere(order: Order, meetingId: string): void {
  if (order.meetingId !== meetingId || order.status !== "proposed") {
    throw new PlatformError(
      409,
      "not_proposed_here",
      `The order is ${seatStatus(order.status)}${order.meetingId === meetingId ? "" : " and was proposed on an earlier day"}; only an order proposed today can be signed.`,
    );
  }
}
