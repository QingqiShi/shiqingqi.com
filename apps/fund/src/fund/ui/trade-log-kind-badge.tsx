"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import type { TradeLogEntry } from "../types.ts";

/** What a line of the trade log records, or `note` for a note that the user left on an order. */
export function TradeLogKindBadge({
  kind,
}: {
  kind: TradeLogEntry["kind"] | "note";
}) {
  switch (kind) {
    case "buy":
      return (
        <Badge size="sm" intent="primary">
          {t({ en: "Buy order", zh: "买单" })}
        </Badge>
      );
    case "sell":
      return (
        <Badge size="sm" intent="warning">
          {t({ en: "Sell order", zh: "卖单" })}
        </Badge>
      );
    case "cancel_order":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Cancelled", zh: "撤单" })}
        </Badge>
      );
    case "vetoed":
      return (
        <Badge size="sm" intent="destructive">
          {t({ en: "Vetoed", zh: "否决" })}
        </Badge>
      );
    case "filled":
      return (
        <Badge size="sm" intent="success">
          {t({ en: "Filled", zh: "成交" })}
        </Badge>
      );
    case "note":
      return (
        <Badge size="sm" intent="warning">
          {t({ en: "Your note", zh: "你的留言" })}
        </Badge>
      );
    case "expired":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Expired", zh: "到期" })}
        </Badge>
      );
    case "split":
      return (
        <Badge size="sm" intent="info">
          {t({ en: "Split", zh: "拆股" })}
        </Badge>
      );
    case "spin_off":
      return (
        <Badge size="sm" intent="info">
          {t({ en: "Spin-off", zh: "分拆上市" })}
        </Badge>
      );
    case "dividend":
      return (
        <Badge size="sm" intent="success">
          {t({ en: "Dividend", zh: "股息" })}
        </Badge>
      );
    case "correction":
      return (
        <Badge size="sm" intent="info">
          {t({ en: "Close corrected", zh: "收盘价修正" })}
        </Badge>
      );
  }
}
