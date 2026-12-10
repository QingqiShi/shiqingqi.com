import { formatPercent } from "./format-percent.ts";

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * The change as a percent of `from`, such as `+13.56%`, or null when `from`
 * is 0. `short` formats it as `formatPercent` does: `-0.2%`, `+27%`.
 */
export function formatPercentChange(
  change: number,
  from: number,
  locale: string,
  { short = false }: { short?: boolean } = {},
): string | null {
  if (from === 0) return null;
  const ratio = change / Math.abs(from);
  if (short) return formatPercent(ratio, locale, true);
  let formatter = formatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: "percent",
      signDisplay: "exceptZero",
      maximumFractionDigits: 2,
    });
    formatters.set(locale, formatter);
  }
  return formatter.format(ratio);
}
