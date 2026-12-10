import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Fill, Order } from "../types.ts";

/** A day after every split: the units of the shares now. */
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

/** An order's shares and limit in the units of one day, and what of it has filled and is open in them. */
export interface OrderUnits {
  quantity: number;
  limitPrice: number;
  /** Shares filled, to 6 decimals. */
  filled: number;
  /** Whole shares still open: read it as it is, never as `quantity` less `filled`. */
  open: number;
}

/** The last day an order can work at the broker: its last day, or the day the PM cancelled it. */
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
 * The New York date whose share units an order's terms are in: that of its
 * proposal. Its first day (`placedFor`) moves to a later approval, and
 * `createdAt` is the database's time, so the earlier of the two.
 */
export function proposedOn(order: Pick<Order, "placedFor" | "createdAt">) {
  const created = exchangeDate(order.createdAt, MARKET_TIME_ZONE);
  return created < order.placedFor ? created : order.placedFor;
}

/**
 * What a share of `symbol` in the units of `from` is in the units of `to`:
 * the ratios of the splits the user confirmed, each from the open of its
 * date, as the book applies them.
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
 * The order in the share units of `day` (now, by default), as a broker
 * adjusts an open order for a split: its terms are in the units of its
 * proposal, and at each split the user confirmed up to its last live day
 * (`lastLiveDay`), what is still open is multiplied by the ratio and
 * rounded down to whole shares, and the limit divided by it, to the cent;
 * a split after that day leaves the ended order as it was. Each fill
 * counts exactly in the units of `day`, as the holdings do, so `quantity`
 * (filled and open) can hold a part of a share.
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

/** The order with its shares and limit in the units of now. */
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
