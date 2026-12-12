import { commission } from "../ledger/commission.ts";
import { TRADING_TERMS } from "../trading-terms.ts";
import type { Instrument, Order, Position, Split } from "../types.ts";
import { formatShares, formatUsd } from "./format-price.ts";

/** The terms of an order that the PM places. USD. */
export type OrderTerms = Pick<
  Order,
  "symbol" | "side" | "quantity" | "limitPrice" | "placedFor" | "validUntil"
> & {
  /** Set when the order is already stored, so that it does not count against itself. */
  id?: string;
};

/** What the hard rules check an order against. */
export interface OrderBook {
  /** USD in the book now. */
  cash: number;
  /** Each position with its lots. */
  positions: readonly Pick<Position, "symbol" | "lots">[];
  instruments: readonly Pick<Instrument, "symbol" | "kind">[];
  /** Splits in the market data on held shares that the user has not confirmed. The lots are still in the share units from before these splits. */
  unconfirmedSplits?: readonly Split[];
  /** Orders of any status. Only `open` orders count, from any day, and only for their shares not yet filled. A `proposed` order from before orders stopped needing a sign-off can no longer open, so it holds no cash or shares. */
  orders: readonly (Pick<
    Order,
    "id" | "symbol" | "side" | "quantity" | "limitPrice" | "status"
  > & {
    /** The whole shares of the order still open. */
    open: number;
  })[];
}

export type BreachCode =
  | "quantity_not_whole"
  | "limit_not_positive"
  | "valid_until_before_placed_for"
  | "not_a_stock"
  | "insufficient_cash"
  | "shares_not_sellable"
  | "no_own_case"
  | "no_bear_case"
  | "above_purchase_limit"
  | "above_main_risk_limit";

/** A check that the order fails, with what to change. */
export interface Breach {
  code: BreachCode;
  message: string;
}

export type OrderCheck = { ok: true } | { ok: false; breaches: Breach[] };

function shares(count: number): string {
  return `${formatShares(count)} share${count === 1 ? "" : "s"}`;
}

/** The cash a buy uses when it fills at its limit price: the value of the shares plus the commission. */
export function buyCostAtLimit(quantity: number, limitPrice: number): number {
  return quantity * limitPrice + commission(quantity, limitPrice);
}

/** The largest number of whole shares that `free` USD buys at `limitPrice`, commission included. */
function mostShares(free: number, limitPrice: number): number {
  let most = Math.max(0, Math.floor((free + 1e-9) / limitPrice));
  while (most > 0 && buyCostAtLimit(most, limitPrice) > free + 1e-9) {
    most = most - 1;
  }
  return most;
}

/**
 * Checks one order against the user's hard rules. The server never
 * changes an order to make it fit. It names each breach, and the PM sends a
 * new order.
 */
export function checkOrder(order: OrderTerms, book: OrderBook): OrderCheck {
  const breaches: Breach[] = [];
  if (!Number.isInteger(order.quantity) || order.quantity <= 0) {
    breaches.push({
      code: "quantity_not_whole",
      message: `The quantity must be a whole number of shares above 0, not ${String(order.quantity)}.`,
    });
  }
  if (!Number.isFinite(order.limitPrice) || order.limitPrice <= 0) {
    breaches.push({
      code: "limit_not_positive",
      message: `The limit price must be above $0, not ${String(order.limitPrice)}.`,
    });
  }
  if (order.validUntil < order.placedFor) {
    breaches.push({
      code: "valid_until_before_placed_for",
      message: `The last day of the order (${order.validUntil}) is before its first day (${order.placedFor}). Give a last day on or after ${order.placedFor}.`,
    });
  }

  const counted = book.orders
    .filter((other) => other.id !== order.id && other.status === "open")
    .map((other) => ({
      ...other,
      quantity: other.open,
    }));

  if (order.side === "buy") {
    const instrument = book.instruments.find((i) => i.symbol === order.symbol);
    if (instrument !== undefined && instrument.kind !== "stock") {
      breaches.push({
        code: "not_a_stock",
        message: `${order.symbol} is not a stock, so the fund cannot buy it.`,
      });
    }
    const valid =
      Number.isInteger(order.quantity) &&
      order.quantity > 0 &&
      Number.isFinite(order.limitPrice) &&
      order.limitPrice > 0;
    if (valid) {
      const fee = commission(order.quantity, order.limitPrice);
      const cost = order.quantity * order.limitPrice + fee;
      const reserved = counted
        .filter((other) => other.side === "buy")
        .reduce(
          (sum, other) =>
            sum + buyCostAtLimit(other.quantity, other.limitPrice),
          0,
        );
      const free = book.cash - reserved;
      if (cost > free + 1e-9) {
        breaches.push({
          code: "insufficient_cash",
          message: `The buy costs ${formatUsd(cost)} at its limit price, including ${formatUsd(fee)} of commission, but only ${formatUsd(free)} of cash is free. The book has ${formatUsd(book.cash)}, and ${formatUsd(reserved)} of it is reserved for the shares not yet filled of other open buys, commission included. At this limit the fund can buy at most ${shares(mostShares(free, order.limitPrice))}.`,
        });
      }
    }
    return breaches.length === 0 ? { ok: true } : { ok: false, breaches };
  }

  const lots =
    book.positions.find((position) => position.symbol === order.symbol)?.lots ??
    [];
  const held = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const sellable = lots
    .filter((lot) => lot.sellableOn <= order.placedFor)
    .reduce((sum, lot) => sum + lot.quantity, 0);
  const reserved = counted
    .filter((other) => other.side === "sell" && other.symbol === order.symbol)
    .reduce((sum, other) => sum + other.quantity, 0);
  const free = Math.max(0, sellable - reserved);
  if (Number.isFinite(order.quantity) && order.quantity > free) {
    const nextSellableOn = lots
      .filter((lot) => lot.sellableOn > order.placedFor)
      .map((lot) => lot.sellableOn)
      .sort()
      .at(0);
    breaches.push({
      code: "shares_not_sellable",
      message: [
        `The fund can sell at most ${shares(free)} of ${order.symbol} on ${order.placedFor}, not ${shares(order.quantity)}.`,
        `It holds ${shares(held)}, and ${shares(sellable)} of them are past the ${String(TRADING_TERMS.minHoldDays)}-day minimum holding period.`,
        reserved > 0
          ? `${shares(reserved)} of those are already in other open sells.`
          : "None of those are in other sells.",
        nextSellableOn === undefined
          ? ""
          : `More shares become sellable on ${nextSellableOn}.`,
        ...(book.unconfirmedSplits ?? [])
          .filter((split) => split.symbol === order.symbol)
          .map(
            (split) =>
              `The user has not confirmed the ${String(split.numerator)}-for-${String(split.denominator)} split of ${order.symbol} on ${split.date}, so the book has not applied it yet, and the shares of lots opened before ${split.date} are still counted in the share units from before the split.`,
          ),
      ]
        .filter(Boolean)
        .join(" "),
    });
  }
  return breaches.length === 0 ? { ok: true } : { ok: false, breaches };
}
