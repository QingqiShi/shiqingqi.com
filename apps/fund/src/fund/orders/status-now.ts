import { and, gte, inArray, lt, or, type SQL } from "drizzle-orm";
import { orders } from "../fund-schema.ts";
import type { Order } from "../types.ts";

const LIVE: readonly Order["status"][] = ["open", "proposed"];

/** True when an order stored as open or waiting for a sign-off has passed its last day by `today` (New York). */
export function pastLastDay(
  order: Pick<Order, "status" | "validUntil">,
  today: string,
): boolean {
  return LIVE.includes(order.status) && order.validUntil < today;
}

/**
 * An order's status as it stands on `today`: an order stored as `open` or
 * `proposed` whose last day has passed is `expired`. Nothing writes that;
 * whoever reads the order reads it so.
 */
export function statusNow(
  order: Pick<Order, "status" | "validUntil">,
  today: string,
): Order["status"] {
  return pastLastDay(order, today) ? "expired" : order.status;
}

/** The order with its status as it stands on `today`. */
export function orderNow<T extends Pick<Order, "status" | "validUntil">>(
  order: T,
  today: string,
): T {
  return pastLastDay(order, today)
    ? { ...order, status: "expired" satisfies Order["status"] }
    : order;
}

/** The rows whose status as it stands on `today` is one of `statuses`. */
export function statusNowIn(
  statuses: readonly Order["status"][],
  today: string,
): SQL | undefined {
  const live = statuses.filter((status) => LIVE.includes(status));
  const settled = statuses.filter((status) => !LIVE.includes(status));
  return or(
    live.length > 0
      ? and(inArray(orders.status, live), gte(orders.validUntil, today))
      : undefined,
    settled.length > 0 ? inArray(orders.status, settled) : undefined,
    settled.includes("expired")
      ? and(inArray(orders.status, [...LIVE]), lt(orders.validUntil, today))
      : undefined,
  );
}
