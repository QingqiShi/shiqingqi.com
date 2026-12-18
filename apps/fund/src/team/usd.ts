/** A USD amount as the agents read it: two decimals, with thousands separators and no currency sign. */
export function usd(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
