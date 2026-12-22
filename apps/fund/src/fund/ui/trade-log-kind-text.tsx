"use client";

import { t } from "@tuja/i18n";
import type { TradeLogEntry } from "../types.ts";

/** What a line of the trade log records, or `note` for a note that the user left on an order. */
export function TradeLogKindText({
  kind,
}: {
  kind: TradeLogEntry["kind"] | "note";
}) {
  switch (kind) {
    case "buy":
      return t({ en: "Buy order", zh: "买单" });
    case "sell":
      return t({ en: "Sell order", zh: "卖单" });
    case "cancel_order":
      return t({ en: "Cancelled", zh: "撤单" });
    case "vetoed":
      return t({ en: "Vetoed", zh: "否决" });
    case "filled":
      return t({ en: "Filled", zh: "成交" });
    case "note":
      return t({ en: "Your note", zh: "你的留言" });
    case "expired":
      return t({ en: "Expired", zh: "到期" });
    case "split":
      return t({ en: "Split", zh: "拆股" });
    case "spin_off":
      return t({ en: "Spin-off", zh: "分拆上市" });
    case "dividend":
      return t({ en: "Dividend", zh: "股息" });
    case "correction":
      return t({ en: "Close corrected", zh: "收盘价修正" });
  }
}
