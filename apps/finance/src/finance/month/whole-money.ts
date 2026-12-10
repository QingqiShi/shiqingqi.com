import { formatMoney } from "../domain/money/format-money.ts";

/** A figure of the Month screen in whole units, such as `+£1,234` and `-£56`. With `"auto"` a total has no sign, such as `£1,234`. */
export function wholeMoney(
  minor: number,
  currency: string,
  locale: string,
  signDisplay: "auto" | "exceptZero" = "exceptZero",
): string {
  return formatMoney(Math.round(minor), currency, locale, {
    signDisplay,
    wholeUnits: true,
  });
}
