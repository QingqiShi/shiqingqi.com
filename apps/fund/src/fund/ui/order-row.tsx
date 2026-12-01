"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { ListRow } from "@tuja/ui/components/list-row";
import type { OrderView } from "../views/order-view.ts";
import { displayDate } from "./display-date.ts";
import { SideBadge } from "./side-badge.tsx";

/** An order that works at the broker. */
export function OrderRow({ order }: { order: OrderView }) {
  const locale = useLocale();
  return (
    <ListRow
      wrap
      leading={<SideBadge side={order.side} />}
      detail={t({
        en: "{name} · good through {date}",
        zh: "{name} · 有效至 {date}",
      })
        .replace("{name}", order.name)
        .replace("{date}", displayDate(order.validUntil, locale, "weekday"))}
      value={order.limitText}
    >
      {`${order.quantity.toLocaleString("en-GB")} × ${order.symbol}`}
    </ListRow>
  );
}
