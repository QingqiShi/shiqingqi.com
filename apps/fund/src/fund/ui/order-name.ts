import { formatShares } from "../orders/format-price.ts";

/** Shares and symbol, which a row and a sheet use as the name of an order, such as `1250 × AAPL`. */
export function orderName(order: { quantity: number; symbol: string }): string {
  return `${formatShares(order.quantity)} × ${order.symbol}`;
}
