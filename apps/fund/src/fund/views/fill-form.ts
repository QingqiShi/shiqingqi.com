import type { Instrument, Order } from "../types.ts";
import { orderView, type OrderView } from "./order-view.ts";

/** An order as the fill form takes it: the dates a fill can have, and the values that the form starts with. */
export interface FillFormOrder extends OrderView {
  /** The earliest date a fill can have. */
  from: string;
  /** The latest date a fill can have. */
  through: string;
  /** The most shares that a fill can have: the order's shares that are not recorded as filled. */
  open: number;
  prefill: { quantity: number; price: number; filledOn: string };
  /** The ids of the order's fills when the page was loaded. `recordFill` receives them back. */
  recorded: readonly string[];
}

/**
 * An order for the fill form. A fill can be dated from the order's first
 * day through `through`: the order's last day or the date it was cancelled,
 * whichever is earlier, and no later than `today`. The form starts with the
 * `open` shares (the shares that the order's other fills leave) at the limit
 * price, or with the values in `prefill`.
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
    /** The date the PM cancelled the order. */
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
