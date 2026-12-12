import { eq, inArray, or, type SQL } from "drizzle-orm";
import { orders } from "../fund-schema.ts";
import type { Order } from "../types.ts";

/** The stored statuses that only an order that went to the trading desk can have: an order opens when it is placed, and only an open order fills or is cancelled. */
const FROM_THE_DESK: readonly Order["status"][] = [
  "open",
  "filled",
  "cancelled",
];

/**
 * True when the stored order went to the trading desk: the PM placed it, or
 * the risk officer approved it while orders needed a sign-off. A proposal
 * that was never approved never reached the desk.
 */
export function reachedDesk(
  order: Pick<Order, "status" | "signoffVerdict">,
): boolean {
  return (
    FROM_THE_DESK.includes(order.status) || order.signoffVerdict === "approve"
  );
}

/** `reachedDesk` as a condition on the stored orders. */
export function reachedDeskWhere(): SQL | undefined {
  return or(
    inArray(orders.status, [...FROM_THE_DESK]),
    eq(orders.signoffVerdict, "approve"),
  );
}
