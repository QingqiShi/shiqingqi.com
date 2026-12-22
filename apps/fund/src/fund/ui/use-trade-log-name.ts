import { t } from "@tuja/i18n";
import { formatShares } from "../orders/format-price.ts";
import type { TradeLogItem } from "../views/load-trade-log.ts";

/** The name of a line of the trade log, such as "Bought 6 AVGO". On the stock's own page (`isOneStock`) it leaves the symbol out. */
export function useTradeLogName(
  isOneStock: boolean,
): (entry: TradeLogItem) => string {
  const words = isOneStock
    ? {
        orderBuy: t({ en: "Buy {n}", zh: "买 {n} 股" }),
        orderSell: t({ en: "Sell {n}", zh: "卖 {n} 股" }),
        fillBuy: t({ en: "Bought {n}", zh: "买入 {n} 股" }),
        fillSell: t({ en: "Sold {n}", zh: "卖出 {n} 股" }),
        dividend: t({ en: "Dividend", zh: "股息" }),
        split: t({ en: "Split {ratio}", zh: "拆股 {ratio}" }),
        correction: t({ en: "Close corrected", zh: "收盘价修正" }),
      }
    : {
        orderBuy: t({ en: "Buy {n} {symbol}", zh: "买 {n} 股 {symbol}" }),
        orderSell: t({ en: "Sell {n} {symbol}", zh: "卖 {n} 股 {symbol}" }),
        fillBuy: t({ en: "Bought {n} {symbol}", zh: "买入 {n} 股 {symbol}" }),
        fillSell: t({ en: "Sold {n} {symbol}", zh: "卖出 {n} 股 {symbol}" }),
        dividend: t({ en: "{symbol} dividend", zh: "{symbol} 股息" }),
        split: t({ en: "{symbol} split {ratio}", zh: "{symbol} 拆股 {ratio}" }),
        correction: t({
          en: "{symbol} close corrected",
          zh: "{symbol} 收盘价修正",
        }),
      };
  const spinOff = t({ en: "Got {n} {symbol}", zh: "得到 {n} 股 {symbol}" });
  return ({ subject, symbol, summary }) => {
    if (subject === null) return summary;
    const named = (template: string) =>
      template.replace("{symbol}", symbol ?? "");
    switch (subject.kind) {
      case "order":
      case "fill":
        return named(
          words[
            `${subject.kind}${subject.side === "buy" ? "Buy" : "Sell"}` as const
          ],
        ).replace("{n}", formatShares(subject.quantity));
      case "dividend":
        return named(words.dividend);
      case "split":
        return named(words.split).replace(
          "{ratio}",
          `${String(subject.numerator)}:${String(subject.denominator)}`,
        );
      case "spinOff":
        return spinOff
          .replace("{n}", formatShares(subject.shares))
          .replace("{symbol}", subject.newSymbol);
      case "correction":
        return named(words.correction);
    }
  };
}
