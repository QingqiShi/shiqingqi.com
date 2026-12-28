import {
  formatPrice,
  formatShares,
  formatUsd,
} from "../orders/format-price.ts";
import type { Order } from "../types.ts";

/** The one-line summaries of the trade log entries that the server writes. */
export const tradeLogText = {
  filled: (
    o: Pick<Order, "side" | "symbol">,
    quantity: number,
    price: number,
    fee: number,
    date: string,
  ) =>
    `${o.side === "buy" ? "Bought" : "Sold"} ${formatShares(quantity)} ${o.symbol} at ${formatPrice(price)} on ${date}, commission ${formatUsd(fee)}`,
  dividend: (
    symbol: string,
    exDate: string,
    amounts: { gross: number; tax: number; net: number },
  ) =>
    `Dividend of ${symbol} (ex-date ${exDate}): ${formatUsd(amounts.gross)} gross, ${formatUsd(amounts.tax)} US withholding tax, ${formatUsd(amounts.net)} net`,
  expired: (
    o: Pick<
      Order,
      "side" | "symbol" | "quantity" | "limitPrice" | "validUntil"
    >,
    filledQuantity = 0,
  ) =>
    filledQuantity === 0
      ? `Expired unfilled on ${o.validUntil}: ${o.side} ${o.symbol} at ${formatPrice(o.limitPrice)}`
      : `Expired on ${o.validUntil} with ${formatShares(filledQuantity)} of ${formatShares(o.quantity)} shares filled: ${o.side} ${o.symbol} at ${formatPrice(o.limitPrice)}`,
  placed: (
    o: Pick<
      Order,
      "side" | "symbol" | "quantity" | "limitPrice" | "validUntil"
    >,
  ) =>
    `${o.side === "buy" ? "Buy" : "Sell"} ${formatShares(o.quantity)} ${o.symbol} at a limit of ${formatPrice(o.limitPrice)}, valid until ${o.validUntil}`,
  placedShort: (
    o: Pick<Order, "side" | "symbol" | "quantity" | "limitPrice">,
  ) =>
    `Left on the order to ${o.side} ${formatShares(o.quantity)} ${o.symbol} at a limit of ${formatPrice(o.limitPrice)}.`,
  cancelled: (o: Pick<Order, "side" | "symbol" | "quantity" | "limitPrice">) =>
    `Cancelled by the PM: ${o.side} ${formatShares(o.quantity)} ${o.symbol} at ${formatPrice(o.limitPrice)}`,
  expiredUnchecked: (validUntil: string) =>
    `Expired: its last day, ${validUntil}, has passed.`,
  unfilledPlan: "The plan for an unfilled order",
  whyPlaced: "Why the order was placed",
  splitConfirmed: (
    symbol: string,
    date: string,
    split: { numerator: number; denominator: number },
    shares: { before: number; after: number },
    cashUsd: number,
  ) => {
    const reverse = split.numerator < split.denominator;
    const ratio = `${String(split.numerator)}:${String(split.denominator)}`;
    return `${reverse ? "Reverse split" : "Split"} of ${symbol} on ${date} (${ratio}) applied to the holdings: ${String(shares.before)} shares became ${String(shares.after)}${cashUsd > 0 ? `, ${formatUsd(cashUsd)} in cash for the fractional share` : ""}`;
  },
  splitNotAtBroker: (
    symbol: string,
    date: string,
    split: { numerator: number; denominator: number },
  ) =>
    `The fund's brokerage account shows no split of ${symbol} on ${date}. The market data has ${String(split.numerator)}:${String(split.denominator)}. The book keeps its shares unchanged`,
  spinOff: (
    parent: string,
    date: string,
    newSymbol: string,
    shares: number,
    cashUsd: number,
  ) =>
    `Spin-off of ${parent} on ${date}: the fund got ${String(shares)} shares of ${newSymbol}${cashUsd > 0 ? ` and ${formatUsd(cashUsd)} in cash for the fractional share` : ""}`,
  closeCorrection: (
    symbol: string,
    date: string,
    raw: string,
    corrected: string,
  ) =>
    `Close of ${symbol} on ${date} corrected: ${raw} at the data source, ${corrected} in the book`,
};
