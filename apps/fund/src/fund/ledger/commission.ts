import { TRADING_TERMS } from "../trading-terms.ts";
import { roundCents } from "./round-cents.ts";

/** The broker's commission, in USD, for `quantity` shares at `price` USD each. */
export function commission(quantity: number, price: number): number {
  const perShare = Math.max(
    quantity * TRADING_TERMS.commissionPerShareUsd,
    TRADING_TERMS.commissionMinimumUsd,
  );
  return roundCents(
    Math.min(perShare, quantity * price * TRADING_TERMS.commissionMaximumShare),
  );
}
