import { t } from "@tuja/i18n";
import { formatShares } from "../orders/format-price.ts";

/** An order in words, such as "Buy 12 DIS". */
export function useOrderWords() {
  const buy = t({ en: "Buy {n} {symbol}", zh: "买 {n} 股 {symbol}" });
  const sell = t({ en: "Sell {n} {symbol}", zh: "卖 {n} 股 {symbol}" });
  return (order: { side: "buy" | "sell"; quantity: number; symbol: string }) =>
    (order.side === "buy" ? buy : sell)
      .replace("{n}", formatShares(order.quantity))
      .replace("{symbol}", order.symbol);
}
