"use client";

import { t } from "@tuja/i18n";
import { Card } from "@tuja/ui/components/card";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { MeetingOrder } from "../views/load-meeting.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import { NoteButton, OrderNotes } from "./order-notes.tsx";
import { OrderReasons } from "./order-reasons.tsx";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { OrderSummary } from "./order-summary.tsx";
import { useSeatName } from "./use-seat-name.ts";

function OrderCard({
  order,
  seatNames,
}: {
  order: MeetingOrder;
  seatNames: SeatNames;
}) {
  const seatName = useSeatName(seatNames);
  const signoff =
    order.signedBy === null
      ? t({ en: "Not signed by the risk officer", zh: "风控没有签字" })
      : (order.signoffVerdict === "veto"
          ? t({ en: "Vetoed by {name}", zh: "{name} 否决" })
          : t({ en: "Approved by {name}", zh: "{name} 签字批准" })
        ).replace("{name}", seatName(order.signedBy));
  return (
    <Card>
      <div css={stack.item}>
        <OrderSummary
          order={order}
          outlook={order.outlook}
          status={<OrderStatusBadge status={order.status} />}
          ends={order.status === "proposed" || order.status === "open"}
        />
        {order.status === "proposed" ? null : (
          <Text as="p" look="caption" tone="muted" measure="none">
            {signoff}
          </Text>
        )}
        {order.statusNote === null ||
        order.statusNote === order.cancelReason ? null : (
          <Text as="p" look="bodySmall" tone="muted" verbatim>
            {order.statusNote}
          </Text>
        )}
        {order.cancelReason === null ? null : (
          <Text as="p" look="bodySmall" tone="muted" verbatim>
            {t({
              en: "Why it was cancelled: {reason}",
              zh: "撤单原因：{reason}",
            }).replace("{reason}", () => order.cancelReason ?? "")}
          </Text>
        )}
        <OrderReasons order={order} />
        <FlowBlock css={stack.item}>
          <OrderNotes notes={order.notes} />
          <div>
            <NoteButton
              orderId={order.id}
              title={(order.side === "buy"
                ? t({
                    en: "Note on the buy of {symbol}",
                    zh: "留言：买入 {symbol}",
                  })
                : t({
                    en: "Note on the sell of {symbol}",
                    zh: "留言：卖出 {symbol}",
                  })
              ).replace("{symbol}", order.symbol)}
            />
          </div>
        </FlowBlock>
      </div>
    </Card>
  );
}

/** Orders of a meeting with their outcome, who signed them and why they were placed. */
export function MeetingOrderList({
  orders,
  seatNames,
}: {
  orders: readonly MeetingOrder[];
  seatNames: SeatNames;
}) {
  return (
    <div css={stack.item}>
      {orders.map((order) => (
        <OrderCard key={order.id} order={order} seatNames={seatNames} />
      ))}
    </div>
  );
}
