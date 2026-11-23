"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import type { Order } from "../types.ts";

/** Where an order stands, in the owner's words. */
export function OrderStatusBadge({ status }: { status: Order["status"] }) {
  switch (status) {
    case "proposed":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Proposed, not live", zh: "提议中，未生效" })}
        </Badge>
      );
    case "withdrawn":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Withdrawn", zh: "已撤回" })}
        </Badge>
      );
    case "vetoed":
      return (
        <Badge size="sm" intent="destructive">
          {t({ en: "Vetoed by risk", zh: "风控否决" })}
        </Badge>
      );
    case "dropped":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Not placed", zh: "未下单" })}
        </Badge>
      );
    case "open":
      return (
        <Badge size="sm" intent="info">
          {t({ en: "Working", zh: "挂单中" })}
        </Badge>
      );
    case "filled":
      return (
        <Badge size="sm" intent="success">
          {t({ en: "Filled", zh: "已成交" })}
        </Badge>
      );
    case "expired":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Expired", zh: "已到期" })}
        </Badge>
      );
    case "cancelled":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Cancelled", zh: "已撤单" })}
        </Badge>
      );
  }
}
