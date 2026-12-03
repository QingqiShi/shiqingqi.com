import type { AfterFill } from "../orders/after-fill.ts";
import { formatPrice } from "../orders/format-price.ts";
import type { Instrument, Order } from "../types.ts";

export interface OrderView {
  id: string;
  side: Order["side"];
  quantity: number;
  symbol: string;
  name: string;
  limitPrice: number;
  limitText: string;
  /** Its first and last day. */
  placedFor: string;
  validUntil: string;
}

/** The last stored close of a stock, as traded. */
export interface LastClose {
  price: number;
  date: string;
}

/** What an order that can still fill means for the fund. */
export interface OrderOutlook {
  last: LastClose | null;
  after: AfterFill | null;
}

/** An order as a row shows it, with its limit in USD. */
export function orderView(
  order: Pick<
    Order,
    | "id"
    | "side"
    | "quantity"
    | "symbol"
    | "limitPrice"
    | "placedFor"
    | "validUntil"
  >,
  instrument: Pick<Instrument, "name">,
): OrderView {
  return {
    id: order.id,
    side: order.side,
    quantity: order.quantity,
    symbol: order.symbol,
    name: instrument.name,
    limitPrice: order.limitPrice,
    limitText: formatPrice(order.limitPrice),
    placedFor: order.placedFor,
    validUntil: order.validUntil,
  };
}
