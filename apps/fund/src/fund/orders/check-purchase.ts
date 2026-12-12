import type { InvestmentCase } from "../decisions/decisions-schema.ts";
import type { Breach } from "./check-order.ts";
import { formatUsd } from "./format-price.ts";

/** The most of the net asset value that the stocks sharing one main risk may take after a purchase, in percent. */
export const MAIN_RISK_LIMIT_PCT = 60;

/** A buy's terms, as the purchase checks read them. USD. */
export interface PurchaseTerms {
  symbol: string;
  quantity: number;
  limitPrice: number;
}

/** What the purchase checks read besides the order. USD. */
export interface PurchaseBook {
  /** The net asset value at the latest close. */
  nav: number;
  /** The purchase limit for one stock, in percent of `nav`. */
  limitPct: number;
  /** The current case of the order's symbol and of every symbol held or in an open buy. */
  cases: ReadonlyMap<
    string,
    Pick<InvestmentCase, "decision" | "bearCase" | "bearAnswer" | "mainRisk">
  >;
  /** Each holding, with its value at the latest close. */
  holdings: readonly { symbol: string; quantity: number; value: number }[];
  /** The open buys other than this one: the shares not yet filled and their limit price. */
  openBuys: readonly { symbol: string; open: number; limitPrice: number }[];
}

/**
 * What the fund has in `symbol` before the buy: its shares held, valued at
 * the buy's limit price for the buy's own symbol and at the latest close
 * for any other, plus its open buys at their limit prices.
 */
function exposureOf(
  symbol: string,
  order: PurchaseTerms,
  book: PurchaseBook,
): number {
  const holding = book.holdings.find((held) => held.symbol === symbol);
  const held =
    holding === undefined
      ? 0
      : symbol === order.symbol
        ? holding.quantity * order.limitPrice
        : holding.value;
  const buying = book.openBuys
    .filter((buy) => buy.symbol === symbol)
    .reduce((sum, buy) => sum + buy.open * buy.limitPrice, 0);
  return held + buying;
}

function pct(part: number, whole: number): string {
  return `${((part / whole) * 100).toFixed(1)}%`;
}

/** The whole shares at `limitPrice` that fit in `room` USD, never below 0. */
function sharesIn(room: number, limitPrice: number): number {
  return Math.max(0, Math.floor((room + 1e-9) / limitPrice));
}

/**
 * The checks of a buy beyond the hard rules, which keep each position
 * resting on a case and keep the fund within the server's limits. A buy
 * needs a current case that says own. A buy that opens a new position also
 * needs the case's bear case and the answer to it. After the buy, the
 * symbol may take at most the purchase limit of the net asset value, and
 * the stocks whose cases share its main risk at most 60%. Holdings and open
 * buys count, so the limits apply only when buying: a rise in price never
 * forces a sale. When `shown` is false, a message gives no shares or value
 * that the fund holds in a stock.
 */
export function checkPurchase(
  order: PurchaseTerms,
  book: PurchaseBook,
  { shown, withheldLine }: { shown: boolean; withheldLine: string },
): Breach[] {
  const { symbol } = order;
  const current = book.cases.get(symbol);
  if (current?.decision !== "own") {
    return [
      {
        code: "no_own_case",
        message:
          current === undefined
            ? `The fund buys only a stock whose current case says own, and ${symbol} has no case. Write one with write_case first.`
            : `The fund buys only a stock whose current case says own, and the current case on ${symbol} says ${current.decision}. Write a new version with write_case if your judgement has changed.`,
      },
    ];
  }
  const breaches: Breach[] = [];
  const isNew =
    !book.holdings.some((held) => held.symbol === symbol) &&
    !book.openBuys.some((buy) => buy.symbol === symbol);
  if (
    isNew &&
    ((current.bearCase ?? "").trim() === "" ||
      (current.bearAnswer ?? "").trim() === "")
  ) {
    breaches.push({
      code: "no_bear_case",
      message: `${symbol} would be a new holding, and its current case has no bear case or no answer to it. Send the bear-case sub-agent, then write a new version of the case with bearCase and bearAnswer.`,
    });
  }
  const cost = order.quantity * order.limitPrice;
  const nav = book.nav;
  const ofNav = `the net asset value of ${formatUsd(nav)} at the latest close`;

  const limit = (book.limitPct / 100) * nav;
  const before = exposureOf(symbol, order, book);
  if (before + cost > limit + 1e-9) {
    breaches.push({
      code: "above_purchase_limit",
      message: shown
        ? `After this buy ${symbol} would be ${formatUsd(before + cost)}, ${pct(before + cost, nav)} of ${ofNav}, counting its shares at the limit price and its open buys. The purchase limit for one stock is ${String(book.limitPct)}% (${formatUsd(limit)}), so at this limit price the fund can buy at most ${String(sharesIn(limit - before, order.limitPrice))} shares of it.`
        : `After this buy ${symbol} would be above the purchase limit for one stock, ${String(book.limitPct)}% of ${ofNav} (${formatUsd(limit)}), counting its shares at the limit price and its open buys. ${withheldLine}`,
    });
  }

  const risk = current.mainRisk;
  const sharing = [
    ...new Set([
      symbol,
      ...book.holdings.map((held) => held.symbol),
      ...book.openBuys.map((buy) => buy.symbol),
    ]),
  ]
    .filter((other) => book.cases.get(other)?.mainRisk === risk)
    .sort();
  const riskLimit = (MAIN_RISK_LIMIT_PCT / 100) * nav;
  const riskBefore = sharing.reduce(
    (sum, other) => sum + exposureOf(other, order, book),
    0,
  );
  if (riskBefore + cost > riskLimit + 1e-9) {
    const names = sharing.join(", ");
    breaches.push({
      code: "above_main_risk_limit",
      message: shown
        ? `After this buy the stocks whose current case names the main risk ${risk} (${names}) would be ${formatUsd(riskBefore + cost)}, ${pct(riskBefore + cost, nav)} of ${ofNav}, counting holdings and open buys. The limit for one main risk is ${String(MAIN_RISK_LIMIT_PCT)}% (${formatUsd(riskLimit)}), so at this limit price the fund can buy at most ${String(sharesIn(riskLimit - riskBefore, order.limitPrice))} shares of ${symbol}.`
        : `After this buy the stocks whose current case names the main risk ${risk} (${names}) would be above the limit for one main risk, ${String(MAIN_RISK_LIMIT_PCT)}% of ${ofNav} (${formatUsd(riskLimit)}), counting holdings and open buys. ${withheldLine}`,
    });
  }
  return breaches;
}
