import { formatPrice, formatUsd } from "../orders/format-price.ts";
import type { Order } from "../types.ts";
import { sayIn, type ReportLanguage } from "./say-in.ts";

/** The one-line summaries of the trade log entries the platform writes. */
export function journalText(language: ReportLanguage) {
  const say = sayIn(language);
  const side = (s: Order["side"]) =>
    s === "buy" ? say("buy", "买入") : say("sell", "卖出");
  return {
    say,
    filled: (
      o: Pick<Order, "side" | "symbol">,
      quantity: number,
      price: number,
      fee: number,
      date: string,
    ) =>
      say(
        `${o.side === "buy" ? "Bought" : "Sold"} ${String(quantity)} ${o.symbol} at ${formatPrice(price)} on ${date}, commission ${formatUsd(fee)}`,
        `成交：${side(o.side)} ${o.symbol} ${String(quantity)} 股，价格 ${formatPrice(price)}，手续费 ${formatUsd(fee)}（${date}）`,
      ),
    notRecorded: (
      o: Pick<Order, "side" | "symbol" | "limitPrice">,
      through: string,
    ) =>
      say(
        `No result recorded through ${through}, so it counts as not filled: ${side(o.side)} ${o.symbol} at ${formatPrice(o.limitPrice)}`,
        `截至 ${through} 没有录入结果，按未成交处理：${side(o.side)} ${o.symbol}，限价 ${formatPrice(o.limitPrice)}`,
      ),
    notRecordedNote: (through: string) =>
      say(
        `No result was recorded for the sessions through ${through} before today's work began, so they count as not filled. If the order is still live, keep it or cancel it.`,
        `当天工作开始前没有截至 ${through} 的结果记录，这些交易日按未成交处理。如果订单仍然有效，请决定继续挂单还是撤单。`,
      ),
    dividend: (
      symbol: string,
      exDate: string,
      amounts: { gross: number; tax: number; net: number },
    ) =>
      say(
        `Dividend of ${symbol} (ex-date ${exDate}): ${formatUsd(amounts.gross)} gross, ${formatUsd(amounts.tax)} US withholding tax, ${formatUsd(amounts.net)} net`,
        `${symbol} 股息（除息日 ${exDate}）：税前 ${formatUsd(amounts.gross)}，美国预扣税 ${formatUsd(amounts.tax)}，税后 ${formatUsd(amounts.net)}`,
      ),
    notFilled: (
      o: Pick<Order, "side" | "symbol" | "limitPrice">,
      through: string,
    ) =>
      say(
        `Not filled through ${through}: ${side(o.side)} ${o.symbol} at ${formatPrice(o.limitPrice)}`,
        `截至 ${through} 未成交：${side(o.side)} ${o.symbol}，限价 ${formatPrice(o.limitPrice)}`,
      ),
    expired: (
      o: Pick<Order, "side" | "symbol" | "limitPrice" | "validUntil">,
    ) =>
      say(
        `Expired unfilled on ${o.validUntil}: ${side(o.side)} ${o.symbol} at ${formatPrice(o.limitPrice)}`,
        `到期未成交（${o.validUntil}）：${side(o.side)} ${o.symbol}，限价 ${formatPrice(o.limitPrice)}`,
      ),
    placed: (
      o: Pick<
        Order,
        "side" | "symbol" | "quantity" | "limitPrice" | "validUntil"
      >,
    ) =>
      say(
        `${o.side === "buy" ? "Buy" : "Sell"} ${String(o.quantity)} ${o.symbol} at a limit of ${formatPrice(o.limitPrice)}, valid until ${o.validUntil}`,
        `${side(o.side)} ${o.symbol} ${String(o.quantity)} 股，限价 ${formatPrice(o.limitPrice)}，有效至 ${o.validUntil}`,
      ),
    vetoed: (o: Pick<Order, "side" | "symbol" | "quantity" | "limitPrice">) =>
      say(
        `Vetoed by the risk officer: ${side(o.side)} ${String(o.quantity)} ${o.symbol} at ${formatPrice(o.limitPrice)}`,
        `风控否决：${side(o.side)} ${o.symbol} ${String(o.quantity)} 股，限价 ${formatPrice(o.limitPrice)}`,
      ),
    cancelled: (
      o: Pick<Order, "side" | "symbol" | "quantity" | "limitPrice">,
    ) =>
      say(
        `Cancelled by the PM: ${side(o.side)} ${String(o.quantity)} ${o.symbol} at ${formatPrice(o.limitPrice)}`,
        `基金经理撤单：${side(o.side)} ${o.symbol} ${String(o.quantity)} 股，限价 ${formatPrice(o.limitPrice)}`,
      ),
    expiredUnchecked: (validUntil: string) =>
      say(
        `Expired: its last day, ${validUntil}, has passed.`,
        `到期：最后一天 ${validUntil} 已过。`,
      ),
    expiredUnsigned: say(
      "Expired: the risk officer never signed it, and its last day has passed.",
      "已到期：风控一直没有签字，最后一天已过。",
    ),
    signOff: say("The risk officer's sign-off", "风控签字"),
    unfilledPlan: say("The plan for an unfilled order", "未成交时的计划"),
    whyPlaced: say("Why the order was placed", "下单理由"),
    splitConfirmed: (
      symbol: string,
      date: string,
      split: { numerator: number; denominator: number },
      shares: { before: number; after: number },
      cashUsd: number,
    ) => {
      const reverse = split.numerator < split.denominator;
      const ratio = `${String(split.numerator)}:${String(split.denominator)}`;
      return say(
        `${reverse ? "Reverse split" : "Split"} of ${symbol} on ${date} (${ratio}) applied to the holdings: ${String(shares.before)} shares became ${String(shares.after)}${cashUsd > 0 ? `, ${formatUsd(cashUsd)} for the part of a share` : ""}`,
        `${symbol} 于 ${date} ${reverse ? "合股" : "拆股"}（${ratio}），已计入持仓：${String(shares.before)} 股变为 ${String(shares.after)} 股${cashUsd > 0 ? `，零股折现 ${formatUsd(cashUsd)}` : ""}`,
      );
    },
    splitNotAtBroker: (
      symbol: string,
      date: string,
      split: { numerator: number; denominator: number },
    ) =>
      say(
        `The fund's brokerage account shows no split of ${symbol} on ${date}. The data has ${String(split.numerator)}:${String(split.denominator)}; the book keeps its shares as they are`,
        `基金的券商账户没有显示 ${symbol} 于 ${date} 拆股。数据源记的是 ${String(split.numerator)}:${String(split.denominator)}；账本里的股数不变`,
      ),
    spinOff: (
      parent: string,
      date: string,
      newSymbol: string,
      shares: number,
      cashUsd: number,
    ) =>
      say(
        `Spin-off of ${parent} on ${date}: the fund got ${String(shares)} ${newSymbol}${cashUsd > 0 ? ` and ${formatUsd(cashUsd)} for the part of a share` : ""}`,
        `${parent} 于 ${date} 分拆上市：基金得到 ${newSymbol} ${String(shares)} 股${cashUsd > 0 ? `，零股折现 ${formatUsd(cashUsd)}` : ""}`,
      ),
    correction: (target: string, raw: string, corrected: string) =>
      say(
        `Correction of ${target}: ${raw} → ${corrected}`,
        `数据更正 ${target}：${raw} → ${corrected}`,
      ),
    correctionRevoked: (target: string) =>
      say(`Correction of ${target} revoked`, `撤销数据更正 ${target}`),
  };
}
