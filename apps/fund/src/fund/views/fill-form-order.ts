import { sessionOnOrBefore } from "../market/session-on-or-before.ts";
import type { Instrument, Order } from "../types.ts";
import { orderView, type OrderView } from "./order-view.ts";

/** An order as the fill form takes it: the days it can have filled on, and what the form starts with. */
export interface FillFormOrder extends OrderView {
  /** The first day a fill can be on. */
  from: string;
  /** The last day a fill can be on. */
  through: string;
  prefill: { quantity: number; price: number; filledOn: string };
}

/**
 * An order for the fill form, from its first session to the last day it
 * can have filled on up to `today`: its last day, or the day that
 * cancelled it. Null when no such day has come, or no session yet since
 * the order was made.
 */
export function fillFormOrder(
  order: Order,
  instrument: Pick<Instrument, "name">,
  {
    today,
    cancelledOn = null,
    prefill,
  }: {
    today: string;
    /** The date of the meeting that cancelled the order. */
    cancelledOn?: string | null;
    prefill?: Partial<FillFormOrder["prefill"]>;
  },
): FillFormOrder | null {
  const lastLive =
    cancelledOn === null || cancelledOn > order.validUntil
      ? order.validUntil
      : cancelledOn;
  const through = lastLive < today ? lastLive : today;
  if (sessionOnOrBefore(through) < order.placedFor) return null;
  const filledOn = prefill?.filledOn ?? through;
  return {
    ...orderView(order, instrument),
    from: order.placedFor,
    through,
    prefill: {
      quantity: prefill?.quantity ?? order.quantity,
      price: prefill?.price ?? order.limitPrice,
      filledOn: filledOn > through ? through : filledOn,
    },
  };
}
