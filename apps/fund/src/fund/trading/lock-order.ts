import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { pastLastDay } from "../orders/status-now.ts";
import { ServerError } from "../server-error.ts";
import type { Order } from "../types.ts";
import { agentStatus } from "./agent-status.ts";

/** Locks the order row until the transaction ends. */
export async function lockOrder(tx: FundDb, orderId: string): Promise<Order> {
  const order = (
    await tx.select().from(orders).where(eq(orders.id, orderId)).for("update")
  ).at(0);
  if (!order) {
    throw new ServerError(
      404,
      "no_such_order",
      "There is no order with this id. get_status lists the orders that are open or wait for the risk officer's sign-off. get_orders lists every order.",
    );
  }
  return order;
}

/** Denies the sign-off when the order no longer waits for the risk officer on `today`. */
export function requireWaiting(order: Order, today: string): void {
  if (pastLastDay(order, today)) {
    throw new ServerError(
      409,
      "not_waiting",
      `The order expired on ${order.validUntil} without a sign-off, so it can no longer be signed.`,
    );
  }
  if (order.status !== "proposed") {
    throw new ServerError(
      409,
      "not_waiting",
      `The order is ${agentStatus(order.status)}; only an order that waits for the risk officer's sign-off can be signed.`,
    );
  }
}
