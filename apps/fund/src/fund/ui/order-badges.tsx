"use client";

import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import type { Order } from "../types.ts";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { SideBadge } from "./side-badge.tsx";

/** The top of an order's sheet: buy or sell, where the order stands when it is not open, and the company. */
export function OrderBadges({
  side,
  name,
  status,
}: {
  side: Order["side"];
  name: string;
  status?: Order["status"];
}) {
  return (
    <div css={stack.tight}>
      <div css={cluster.inline}>
        <SideBadge side={side} />
        {status === undefined ? null : <OrderStatusBadge status={status} />}
      </div>
      <Text as="p" look="bodySmall" tone="muted" measure="none">
        {name}
      </Text>
    </div>
  );
}
