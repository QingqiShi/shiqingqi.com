import { addSessions } from "../market/add-sessions.ts";
import type { Order } from "../types.ts";

/**
 * The open orders whose owner has not yet said what happened in each of
 * their sessions before `asOf`, each with `through`: the last session the
 * owner answers for now. The meeting of `asOf` counts those sessions as not
 * filled.
 */
export function ordersNeedingCheck<
  T extends Pick<
    Order,
    "status" | "placedFor" | "validUntil" | "checkedThrough"
  >,
>(openOrders: readonly T[], asOf: string): { order: T; through: string }[] {
  const lastSession = addSessions(asOf, -1);
  return openOrders.flatMap((order) => {
    if (order.status !== "open" || order.placedFor >= asOf) return [];
    const through =
      order.validUntil < lastSession ? order.validUntil : lastSession;
    return order.checkedThrough === null || order.checkedThrough < through
      ? [{ order, through }]
      : [];
  });
}
