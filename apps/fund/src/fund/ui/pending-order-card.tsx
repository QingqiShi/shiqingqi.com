"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Card } from "@tuja/ui/components/card";
import { CardDescription } from "@tuja/ui/components/card-description";
import { CardHeader } from "@tuja/ui/components/card-header";
import { CardTitle } from "@tuja/ui/components/card-title";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import type { PendingOrderView } from "../views/load-desk.ts";
import { displayDate } from "./display-date.ts";
import { NoFillNote } from "./no-fill-note.tsx";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { OutcomeButtons } from "./outcome-buttons.tsx";
import { SideBadge } from "./side-badge.tsx";

/**
 * One order that waits for the owner: what it was, and the two answers.
 */
export function PendingOrderCard({ order }: { order: PendingOrderView }) {
  const locale = useLocale();
  const shares =
    order.quantity === 1
      ? t({ en: "1 share", zh: "1 股" })
      : t({ en: "{n} shares", zh: "{n} 股" }).replace(
          "{n}",
          order.quantity.toLocaleString("en-GB"),
        );
  const through = displayDate(order.through, locale, "weekday");

  return (
    <Card>
      <div css={stack.item}>
        <CardHeader
          action={
            <div css={cluster.tight}>
              {order.expired ? <OrderStatusBadge status="expired" /> : null}
              <SideBadge side={order.side} />
            </div>
          }
        >
          <CardTitle level={3}>{`${shares} ${order.symbol}`}</CardTitle>
          <CardDescription>
            {t({
              en: "{name} · limit {limit} · live {from} to {to}",
              zh: "{name} · 限价 {limit} · 有效期 {from} 至 {to}",
            })
              .replace("{name}", order.name)
              .replace("{limit}", order.limitText)
              .replace(
                "{from}",
                displayDate(order.placedFor, locale, "weekday"),
              )
              .replace(
                "{to}",
                displayDate(order.validUntil, locale, "weekday"),
              )}
          </CardDescription>
        </CardHeader>
        {order.checkedThrough === null ? null : (
          <NoFillNote
            checkedThrough={order.checkedThrough}
            lateFill={order.lateFill}
          />
        )}
        <Text as="p" look="bodySmall" tone="muted" measure="none">
          {t({
            en: "Did it fill by {day}? Check the broker, then say.",
            zh: "截至 {day} 成交了吗？请在券商处确认后回答。",
          }).replace("{day}", through)}
        </Text>
        <OutcomeButtons order={order} />
      </div>
    </Card>
  );
}
