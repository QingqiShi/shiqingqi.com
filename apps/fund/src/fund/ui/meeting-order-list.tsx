"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { formatPrice } from "../orders/format-price.ts";
import type { MeetingOrder } from "../views/load-meeting.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import { displayDate } from "./display-date.ts";
import { MarkdownText } from "./markdown-text.tsx";
import { NoteButton, OrderNotes } from "./order-notes.tsx";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { SideBadge } from "./side-badge.tsx";
import { useSeatName } from "./use-seat-name.ts";

function OrderRow({
  order,
  seatNames,
}: {
  order: MeetingOrder;
  seatNames: SeatNames;
}) {
  const locale = useLocale();
  const seatName = useSeatName(seatNames);
  const signoff =
    order.signedBy === null
      ? t({ en: "Not signed by the risk officer", zh: "风控没有签字" })
      : (order.signoffVerdict === "veto"
          ? t({ en: "Vetoed by {name}", zh: "{name} 否决" })
          : t({ en: "Approved by {name}", zh: "{name} 签字批准" })
        ).replace("{name}", seatName(order.signedBy));
  return (
    <ListRow
      wrap
      leading={<SideBadge side={order.side} />}
      detail={t({
        en: "Limit {limit} · {from} to {to}",
        zh: "限价 {limit} · {from} 至 {to}",
      })
        .replace("{limit}", formatPrice(order.limitPrice))
        .replace("{from}", displayDate(order.placedFor, locale, "day"))
        .replace("{to}", displayDate(order.validUntil, locale, "day"))}
      trailing={<OrderStatusBadge status={order.status} />}
      extra={
        <>
          {order.status === "proposed" ? null : (
            <Text as="span" look="caption" tone="muted">
              {signoff}
            </Text>
          )}
          {order.statusNote === null ||
          order.statusNote === order.cancelReason ? null : (
            <Text as="span" look="caption" tone="muted" verbatim>
              {order.statusNote}
            </Text>
          )}
          {order.filled === 0 || order.status === "filled" ? null : (
            <Text as="span" look="caption" tone="muted">
              {t({
                en: "{filled} of {quantity} shares filled",
                zh: "{quantity} 股中成交了 {filled} 股",
              })
                .replace("{filled}", order.filled.toLocaleString("en-GB"))
                .replace("{quantity}", order.quantity.toLocaleString("en-GB"))}
            </Text>
          )}
          {order.cancelReason === null ? null : (
            <Text as="span" look="caption" tone="muted" verbatim>
              {t({
                en: "Why it was cancelled: {reason}",
                zh: "撤单原因：{reason}",
              }).replace("{reason}", order.cancelReason)}
            </Text>
          )}
        </>
      }
      below={
        <div css={stack.tight}>
          <Disclosure summary={t({ en: "Why this order", zh: "下单理由" })}>
            <div css={stack.item}>
              <MarkdownText>{order.rationale}</MarkdownText>
              <Text as="p" look="bodySmall" tone="muted" verbatim>
                {t({
                  en: "If it does not fill: {plan}",
                  zh: "若未成交：{plan}",
                }).replace("{plan}", order.unfilledPlan)}
              </Text>
            </div>
          </Disclosure>
          {order.signoffNote === null ? null : (
            <Disclosure
              summary={t({ en: "The risk officer's note", zh: "风控签字意见" })}
            >
              <MarkdownText>{order.signoffNote}</MarkdownText>
            </Disclosure>
          )}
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
        </div>
      }
    >
      {`${order.quantity.toLocaleString("en-GB")} × ${order.symbol}`}
    </ListRow>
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
    <List>
      {orders.map((order) => (
        <OrderRow key={order.id} order={order} seatNames={seatNames} />
      ))}
    </List>
  );
}
