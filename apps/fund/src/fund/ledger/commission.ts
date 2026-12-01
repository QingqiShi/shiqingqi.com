import { GUARDRAILS } from "../guardrails.ts";
import { roundCents } from "./round-cents.ts";

/** The broker's commission, in USD, for `quantity` shares at `price` USD each. */
export function commission(quantity: number, price: number): number {
  const perShare = Math.max(
    quantity * GUARDRAILS.commissionPerShareUsd,
    GUARDRAILS.commissionMinimumUsd,
  );
  return roundCents(
    Math.min(perShare, quantity * price * GUARDRAILS.commissionMaximumShare),
  );
}
