import { roundCents } from "../ledger/round-cents.ts";

/** A price in USD as a broker quotes it, such as `$182.10` or `$0.0125`. */
export function formatPrice(price: number): string {
  return `$${price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`;
}

/** An amount in USD to the cent, such as `$1,234.50`. */
export function formatUsd(amount: number): string {
  return `$${roundCents(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** A number of shares, whole or with a fractional share to at most 6 decimals, such as `1250` or `4.333333`. */
export function formatShares(shares: number): string {
  return shares.toLocaleString("en-US", {
    maximumFractionDigits: 6,
    useGrouping: false,
  });
}
