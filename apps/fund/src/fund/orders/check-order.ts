import { GUARDRAILS } from "../guardrails.ts";
import { commission } from "../ledger/commission.ts";
import type { Instrument, Order, Position, Split } from "../types.ts";
import { formatUsd } from "./format-price.ts";

/** The terms of an order that the PM proposes. USD. */
export type OrderTerms = Pick<
  Order,
  "symbol" | "side" | "quantity" | "limitPrice" | "placedFor" | "validUntil"
> & {
  /** Set when the order is already stored, so that it does not count against itself. */
  id?: string;
};

/** What the hard rules check an order against. */
export interface OrderBook {
  /** The meeting that proposes the order. */
  meetingId: string;
  /** USD in the book now. */
  cash: number;
  /** Each position with its lots. */
  positions: readonly Pick<Position, "symbol" | "lots">[];
  instruments: readonly Pick<Instrument, "symbol" | "kind" | "active">[];
  /** Splits of the data on held shares that wait for the owner's confirmation; the lots are still in the units before them. */
  waitingSplits?: readonly Split[];
  /** Orders of any status; only `open` ones and `proposed` ones of this meeting count. */
  orders: readonly Pick<
    Order,
    | "id"
    | "meetingId"
    | "symbol"
    | "side"
    | "quantity"
    | "limitPrice"
    | "status"
  >[];
}

export type BreachCode =
  | "quantity_not_whole"
  | "limit_not_positive"
  | "valid_until_before_placed_for"
  | "not_in_universe"
  | "insufficient_cash"
  | "shares_not_sellable";

/** A hard rule the order breaks, with what to change. */
export interface Breach {
  code: BreachCode;
  message: string;
}

export type OrderCheck = { ok: true } | { ok: false; breaches: Breach[] };

function shares(count: number): string {
  return `${String(count)} share${count === 1 ? "" : "s"}`;
}

/** What a buy takes from cash at its limit: its value and its commission there. */
export function buyCostAtLimit(quantity: number, limitPrice: number): number {
  return quantity * limitPrice + commission(quantity, limitPrice);
}

/** The most whole shares whose cost at `limitPrice`, commission included, fits in `free`. */
function mostShares(free: number, limitPrice: number): number {
  let most = Math.max(0, Math.floor((free + 1e-9) / limitPrice));
  while (most > 0 && buyCostAtLimit(most, limitPrice) > free + 1e-9) {
    most = most - 1;
  }
  return most;
}

/**
 * The owner's hard rules for one order. The platform never changes an
 * order to fit: it names each breach, and the PM sends a new order.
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

  const counted = book.orders.filter(
    (other) =>
      other.id !== order.id &&
      (other.status === "open" ||
        (other.status === "proposed" && other.meetingId === book.meetingId)),
  );

  if (order.side === "buy") {
    const instrument = book.instruments.find((i) => i.symbol === order.symbol);
    if (!instrument || instrument.kind !== "stock" || !instrument.active) {
      const heldLots =
        book.positions.find((position) => position.symbol === order.symbol)
          ?.lots ?? [];
      const spinOff = heldLots.find((lot) => lot.spinOff)?.spinOff;
      breaches.push({
        code: "not_in_universe",
        message:
          spinOff !== undefined
            ? `${order.symbol} is not a stock of the universe (the S&P 500). The fund holds it from the spin-off of ${spinOff.parent} on ${spinOff.date}: it may sell these shares, but it cannot buy more.`
            : heldLots.length > 0
              ? `${order.symbol} is not a stock of the universe (the S&P 500) any more. The fund may sell the shares it holds, but it cannot buy more.`
              : `${order.symbol} is not a stock of the universe (the S&P 500), so the fund cannot buy it.`,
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
          message: `The buy costs ${formatUsd(cost)} at its limit, ${formatUsd(fee)} of commission included, but only ${formatUsd(free)} of cash is free: ${formatUsd(book.cash)} in the book less ${formatUsd(reserved)} for other buys that are open or proposed today, their commissions included. At this limit the fund can buy at most ${shares(mostShares(free, order.limitPrice))}.`,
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
    .filter((lot) => lot.unlockOn <= order.placedFor)
    .reduce((sum, lot) => sum + lot.quantity, 0);
  const reserved = counted
    .filter((other) => other.side === "sell" && other.symbol === order.symbol)
    .reduce((sum, other) => sum + other.quantity, 0);
  const free = Math.max(0, sellable - reserved);
  if (Number.isFinite(order.quantity) && order.quantity > free) {
    const nextUnlock = lots
      .filter((lot) => lot.unlockOn > order.placedFor)
      .map((lot) => lot.unlockOn)
      .sort()
      .at(0);
    breaches.push({
      code: "shares_not_sellable",
      message: [
        `The fund can sell at most ${shares(free)} of ${order.symbol} on ${order.placedFor}, not ${shares(order.quantity)}.`,
        `It holds ${shares(held)}; ${shares(sellable)} are past the ${String(GUARDRAILS.minHoldDays)}-day hold`,
        reserved > 0
          ? `and ${shares(reserved)} are already in other sells that are open or proposed today.`
          : "and none are in other sells.",
        nextUnlock === undefined ? "" : `More shares unlock on ${nextUnlock}.`,
        ...(book.waitingSplits ?? [])
          .filter((split) => split.symbol === order.symbol)
          .map(
            (split) =>
              `A ${String(split.numerator)}-for-${String(split.denominator)} split of ${order.symbol} on ${split.date} has not been applied to the holdings yet, so the shares of lots opened before ${split.date} are counted in the units before the split.`,
          ),
      ]
        .filter(Boolean)
        .join(" "),
    });
  }
  return breaches.length === 0 ? { ok: true } : { ok: false, breaches };
}
