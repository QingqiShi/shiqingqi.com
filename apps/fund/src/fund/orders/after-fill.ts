import { commission } from "../ledger/commission.ts";
import { roundCents } from "../ledger/round-cents.ts";
import type { Order, ValuedPortfolio } from "../types.ts";

/** How the fund would be split if the rest of one order filled at its limit, in percent of its value. */
export interface AfterFill {
  /** The order's stock before the fill and after it. */
  beforePct: number;
  weightPct: number;
  /** Every other holding together. */
  othersPct: number;
  cashPct: number;
  /** USD. */
  cash: number;
  nav: number;
}

/**
 * The fund after the `open` shares of an order fill at its limit, with no
 * other order filled. Shares bought count at cost, commission included, as
 * their lot does; shares held count at their value now. Null when the fund
 * has no value, or no longer has the cash or the shares.
 */
export function afterFill(
  order: Pick<Order, "side" | "symbol" | "limitPrice"> & { open: number },
  portfolio: Pick<ValuedPortfolio, "nav" | "cash"> & {
    positions: readonly Pick<
      ValuedPortfolio["positions"][number],
      "symbol" | "quantity" | "marketValue"
    >[];
  },
): AfterFill | null {
  const { side, symbol, limitPrice, open } = order;
  if (open <= 0 || portfolio.nav <= 0) return null;
  const held = portfolio.positions.find((p) => p.symbol === symbol);
  const heldValue = held?.marketValue ?? 0;
  const others = portfolio.nav - portfolio.cash - heldValue;
  const value = open * limitPrice;
  const fee = commission(open, limitPrice);
  const cash = roundCents(
    side === "buy"
      ? portfolio.cash - value - fee
      : portfolio.cash + value - fee,
  );
  if (cash < 0) return null;
  let after: number;
  if (side === "buy") {
    after = heldValue + value + fee;
  } else {
    if (held === undefined || held.quantity < open) return null;
    after = heldValue * (1 - open / held.quantity);
  }
  const nav = roundCents(cash + others + after);
  if (nav <= 0) return null;
  return {
    beforePct: (heldValue / portfolio.nav) * 100,
    weightPct: (after / nav) * 100,
    othersPct: (others / nav) * 100,
    cashPct: (cash / nav) * 100,
    cash,
    nav,
  };
}
