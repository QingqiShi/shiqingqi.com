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
      "There is no order with this id. get_status lists the open orders, the orders that wait for the risk officer's sign-off and today's orders.",
    );
  }
  return order;
}

/** Refuses an order that no longer waits for the risk officer's sign-off. */
export function requireWaiting(order: Order): void {
  if (order.status !== "proposed") {
    throw new PlatformError(
      409,
      "not_waiting",
      `The order is ${seatStatus(order.status)}; only an order that waits for the risk officer's sign-off can be signed.`,
    );
  }
}
