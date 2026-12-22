import { t } from "@tuja/i18n";
import type { PriceMark } from "../views/price-line-range.ts";
import type { PricePoint } from "../views/price-points.ts";
import { formatMoney } from "./format-money.ts";
import { useDisplayDate } from "./today.tsx";

/** A day of a stock's price that the user reads. */
export interface PriceReading extends PricePoint {
  marks: readonly PriceMark["kind"][];
}

/** What the fund did on a day that the line marks. */
export function useMarkNames(): Record<PriceMark["kind"], string> {
  return {
    buy: t({ en: "Bought", zh: "买入" }),
    sell: t({ en: "Sold", zh: "卖出" }),
    pass: t({ en: "Passed", zh: "放弃" }),
  };
}

/** Writes a day of the line in words: its date, its close, and what the fund did. */
export function usePriceReadingText(): (reading: PriceReading) => string {
  const displayDay = useDisplayDate();
  const names = {
    ...useMarkNames(),
    pass: t({ en: "when we passed", zh: "放弃时的价格" }),
  };
  return ({ date, price, marks }) =>
    [
      displayDay(date, "weekday"),
      formatMoney(price),
      ...marks.map((kind) => names[kind]),
    ].join(" · ");
}
