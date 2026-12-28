import type { SupportedLocale } from "@tuja/i18n/types";
import type { Order } from "../types.ts";
import { displayDate } from "../ui/display-date.ts";
import type { DeskText } from "./desk-error.ts";

type Say = (en: string, zh: string) => string;

/** The helpers for writing, in one language, a sentence that the user reads on the site. */
export interface DeskWords {
  say: Say;
  /** Formats a `YYYY-MM-DD` date the way the site shows dates. */
  day: (date: string) => string;
  /** Formats a whole number of shares. */
  count: (n: number) => string;
  status: (status: Order["status"]) => string;
  side: (side: Order["side"]) => string;
}

function wordsIn(locale: SupportedLocale): DeskWords {
  const say: Say = (en, zh) => (locale === "zh" ? zh : en);
  return {
    say,
    day: (date) => displayDate(date, locale, "dayYear"),
    count: (n) => n.toLocaleString("en-GB"),
    status: (status) => {
      switch (status) {
        case "proposed":
          return say("proposed", "提议中");
        case "withdrawn":
          return say("withdrawn", "已撤回");
        case "vetoed":
          return say("vetoed", "已被否决");
        case "dropped":
          return say("dropped", "已放弃");
        case "open":
          return say("open", "挂单中");
        case "filled":
          return say("filled", "已成交");
        case "expired":
          return say("expired", "已到期");
        case "cancelled":
          return say("cancelled", "已撤单");
      }
    },
    side: (side) => (side === "buy" ? say("buy", "买入") : say("sell", "卖出")),
  };
}

/** A sentence for the user in each language of the site. `write` is called once per language, with that language's helpers. */
export function deskText(write: (words: DeskWords) => string): DeskText {
  return { en: write(wordsIn("en")), zh: write(wordsIn("zh")) };
}

export const NO_SUCH_ORDER: DeskText = deskText(({ say }) =>
  say("There is no such order.", "没有这笔订单。"),
);

/** The denial for an answer about an order that is no longer open. */
export function orderNotOpen(order: Pick<Order, "status">): DeskText {
  return deskText(({ say, status }) =>
    say(
      `The order is ${status(order.status)}, not open.`,
      `这笔订单${status(order.status)}，不再挂着。`,
    ),
  );
}

export const SPLIT_ALREADY_CONFIRMED: DeskText = deskText(({ say }) =>
  say("This split is already confirmed.", "这次拆股已经确认过了。"),
);

export const FRACTION_CASH: DeskText = deskText(({ say }) =>
  say(
    "The cash for a fractional share must be zero or more, and a whole number of cents.",
    "零股折现金额必须不小于 0，精确到美分。",
  ),
);

export function notAStock(symbol: string): DeskText {
  return deskText(({ say }) =>
    say(`${symbol} is not a stock.`, `${symbol} 不是股票。`),
  );
}

export function unknownTicker(symbol: string): DeskText {
  return deskText(({ say }) =>
    say(
      `The market data source knows no ticker ${symbol}. Check the ticker at your broker.`,
      `数据源里没有代码为 ${symbol} 的股票。请对照券商核对代码。`,
    ),
  );
}
