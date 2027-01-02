import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import type { Order } from "../types.ts";

/** Locks the order row until the transaction ends. */
export async function lockOrder(tx: FundDb, orderId: string): Promise<Order> {
  const order = (
    await tx.select().from(orders).where(eq(orders.id, orderId)).for("update")
  ).at(0);
  if (!order) {
    throw new ServerError(
      404,
      "no_such_order",
      "There is no order with this id. get_status lists the open orders, and orders.json in the logs folder has every order.",
    );
  }
  return order;
}
