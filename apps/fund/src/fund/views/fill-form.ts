import type { Instrument, Order } from "../types.ts";
import { orderView, type OrderView } from "./order-view.ts";

/** An order as the fill form takes it: the days it can have filled on, and what the form starts with. */
export interface FillFormOrder extends OrderView {
  /** The first day a fill can be on. */
  from: string;
  /** The last day a fill can be on. */
  through: string;
  /** The most shares the fill can be: those of the order not recorded as filled. */
  open: number;
  prefill: { quantity: number; price: number; filledOn: string };
  /** The ids of the order's fills when the page was loaded; the record of a fill sends them back (`recordFill`). */
  recorded: readonly string[];
}

/**
 * An order for the fill form, from its first day to the last day it can
 * have filled on up to `today`: its last day, or the day that cancelled
 * it. It starts with the `open` shares, those its other fills leave,
 * and the limit, or with `prefill`.
 */
export function fillForm(
  order: Order,
  instrument: Pick<Instrument, "name">,
  {
    today,
    open,
    cancelledOn = null,
    prefill,
    recorded,
  }: {
    today: string;
    open: number;
    recorded: readonly string[];
    /** The date of the PM's cancel of the order. */
    cancelledOn?: string | null;
    prefill?: Partial<FillFormOrder["prefill"]>;
  },
): FillFormOrder {
  const lastLive =
    cancelledOn === null || cancelledOn > order.validUntil
      ? order.validUntil
      : cancelledOn;
  const through = lastLive < today ? lastLive : today;
  const filledOn = prefill?.filledOn ?? through;
  return {
    ...orderView(order, instrument),
    from: order.placedFor,
    through,
    open,
    prefill: {
      quantity: prefill?.quantity ?? open,
      price: prefill?.price ?? order.limitPrice,
      filledOn: filledOn > through ? through : filledOn,
    },
    recorded,
  };
}
