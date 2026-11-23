const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const wholeUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/**
 * An amount in USD. `signed` writes a plus or a minus sign in front, for a
 * change; `whole` drops the cents, for a large headline figure.
 */
export function formatMoney(
  amount: number,
  { signed = false, whole = false }: { signed?: boolean; whole?: boolean } = {},
): string {
  const format = whole ? wholeUsd : usd;
  const rounded = whole ? Math.round(amount) : Math.round(amount * 100) / 100;
  const text = format.format(Math.abs(rounded));
  if (rounded < 0) return `−${text}`;
  return signed && rounded > 0 ? `+${text}` : text;
}
