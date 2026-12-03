"use client";

import { t } from "@tuja/i18n";
import { Card } from "@tuja/ui/components/card";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { CancelledOrderView } from "../views/load-desk.ts";
import { OrderActionsRow } from "./order-actions-row.tsx";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { OrderSummary } from "./order-summary.tsx";

/** An order that the PM cancelled after it went live: what to take off at the broker, and a fill if it filled first. */
export function CancelledOrderCard({ order }: { order: CancelledOrderView }) {
  return (
    <Card>
      <div css={stack.item}>
        <OrderSummary
          order={order}
          status={<OrderStatusBadge status="cancelled" />}
          ends={false}
        />
        {order.reason === null ? null : (
          <Text as="p" look="bodySmall" tone="muted" verbatim>
            {t({
              en: "Why it was cancelled: {reason}",
              zh: "撤单原因：{reason}",
            }).replace("{reason}", () => order.reason ?? "")}
          </Text>
        )}
        <OrderActionsRow order={order} />
      </div>
    </Card>
  );
}
