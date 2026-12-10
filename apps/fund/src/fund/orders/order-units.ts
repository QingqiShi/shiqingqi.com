import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Fill, Order } from "../types.ts";

/** A date after every split, so that it gives the current share units. */
export const UNITS_NOW = "9999-12-31";

export type UnitsOrder = Pick<
  Order,
  | "symbol"
  | "quantity"
  | "limitPrice"
  | "placedFor"
  | "createdAt"
  | "validUntil"
  | "cancelInTeamSessionId"
  | "resolvedAt"
>;

export type UnitsFill = Pick<Fill, "quantity" | "filledOn">;

/** An order's quantity and limit price in the share units of one day, with the shares filled and the shares still open in those units. */
export interface OrderUnits {
  quantity: number;
  limitPrice: number;
  /** Shares filled, to 6 decimals. */
  filled: number;
  /** Whole shares still open. Use it as it is; never compute it as `quantity` less `filled`. */
  open: number;
}

/** The last day the order is live at the broker: its last day, or the day the PM cancelled it if that is earlier. */
export function lastLiveDay(
  order: Pick<Order, "validUntil" | "cancelInTeamSessionId" | "resolvedAt">,
): string {
  if (order.cancelInTeamSessionId === null || order.resolvedAt === null) {
    return order.validUntil;
  }
  const cancelledOn = exchangeDate(order.resolvedAt, MARKET_TIME_ZONE);
  return cancelledOn < order.validUntil ? cancelledOn : order.validUntil;
}

const toMillionths = (shares: number) => Math.round(shares * 1e6) / 1e6;

/**
 * The New York date of the order's proposal. The order's terms are in the
 * share units of that date. It is the earlier of `placedFor` and the date of
 * `createdAt` (the database's time), because `placedFor` moves to the
 * approval date when the approval comes on a later day.
 */
export function proposedOn(order: Pick<Order, "placedFor" | "createdAt">) {
  const created = exchangeDate(order.createdAt, MARKET_TIME_ZONE);
  return created < order.placedFor ? created : order.placedFor;
}

/**
 * How many shares in the units of `to` one share of `symbol` in the units
 * of `from` becomes: the product of the ratios of the confirmed splits that
 * fall after the earlier date and up to the later one. A split takes effect
 * at the open of its date, as in the book.
 */
export function splitRatio(
  splits: readonly LedgerSplit[],
  symbol: string,
  from: string,
  to: string,
): number {
  const [low, high] = from <= to ? [from, to] : [to, from];
  let ratio = 1;
  for (const split of splits) {
    if (split.symbol !== symbol || split.date <= low || split.date > high) {
      continue;
    }
    ratio *= split.numerator / split.denominator;
  }
  return from <= to ? ratio : 1 / ratio;
}

/**
 * The order in the share units of `day` (the current units, by default).
 * It follows how a broker adjusts an open order for a split. The order's
 * terms start in the share units of its proposal. At each split that the
 * user confirmed up to the order's last live day (`lastLiveDay`), the
 * shares still open are multiplied by the ratio and rounded down to whole
 * shares, and the limit is divided by the ratio and rounded to the cent. A
 * split after that day leaves the ended order as it was. Each fill is
 * converted exactly, as the holdings are, so `quantity` (filled plus open)
 * can include a fractional share.
 */
export function orderUnits(
  order: UnitsOrder,
  fills: readonly UnitsFill[],
  splits: readonly LedgerSplit[],
  day: string = UNITS_NOW,
): OrderUnits {
  const from = proposedOn(order);
  const end = lastLiveDay(order);
  const restDay = end < day ? end : day;
  const ratio = splitRatio(splits, order.symbol, from, restDay);
  const limitPrice =
    ratio === 1 ? order.limitPrice : roundCents(order.limitPrice / ratio);
  const between = splits
    .filter(
      (split) =>
        split.symbol === order.symbol &&
        split.date > from &&
        split.date <= restDay,
    )
    .toSorted((a, b) => a.date.localeCompare(b.date));
  const byDate = fills.toSorted((a, b) => a.filledOn.localeCompare(b.filledOn));
  let open = order.quantity;
  let counted = 0;
  for (const split of between) {
    for (
      ;
      counted < byDate.length && byDate[counted].filledOn < split.date;
      counted += 1
    ) {
      open -= byDate[counted].quantity;
    }
    open = Math.floor(
      (Math.max(0, open) * split.numerator) / split.denominator + 1e-9,
    );
  }
  for (const fill of byDate.slice(counted)) {
    open -=
      fill.quantity * splitRatio(splits, order.symbol, fill.filledOn, restDay);
  }
  open = Math.max(0, Math.floor(open + 1e-9));
  const filled = toMillionths(
    fills.reduce(
      (sum, fill) =>
        sum +
        fill.quantity * splitRatio(splits, order.symbol, fill.filledOn, day),
      0,
    ),
  );
  return { quantity: toMillionths(filled + open), limitPrice, filled, open };
}

/** The order with its quantity and limit price in the current share units. */
export function inUnitsNow<T extends UnitsOrder>(
  order: T,
  fills: readonly UnitsFill[],
  splits: readonly LedgerSplit[],
): T & { filledQuantity: number; openQuantity: number } {
  const units = orderUnits(order, fills, splits);
  return {
    ...order,
    quantity: units.quantity,
    limitPrice: units.limitPrice,
    filledQuantity: units.filled,
    openQuantity: units.open,
  };
}
