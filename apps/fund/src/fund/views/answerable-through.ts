import { sessionOnOrBefore } from "../market/session-on-or-before.ts";
import type { Order } from "../types.ts";

/**
 * The last session, up to `today`, for which the owner can say what happened
 * to an order of the meeting on the Desk: null before its first session, and
 * once the owner has answered through that date.
 */
export function answerableThrough(
  order: Pick<Order, "placedFor" | "validUntil" | "checkedThrough">,
  today: string,
): string | null {
  if (today < order.placedFor) return null;
  const through = order.validUntil < today ? order.validUntil : today;
  if (sessionOnOrBefore(through) < order.placedFor) return null;
  if (order.checkedThrough !== null && order.checkedThrough >= through) {
    return null;
  }
  return through;
}
