"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import type { ReactNode } from "react";
import { formatPrice, formatShares } from "../orders/format-price.ts";
import type { OrderActions } from "../views/load-desk.ts";
import { displayDate } from "./display-date.ts";
import { LeaveNoteButton, OrderNotes } from "./order-notes.tsx";
import type { StepLead } from "./use-step-leads.ts";

/**
 * What the user has recorded on an order, and what the user can still do
 * there: the fills and notes so far, a button to record a fill of the shares
 * still open, and a button to leave a note for the team. `main` is a button
 * for the order's main action, which then comes first and takes the primary
 * look from the fill button.
 */
export function OrderActionsRow({
  order,
  fillLead,
  noteLead,
  main,
}: {
  order: OrderActions & { quantity: number };
  fillLead: StepLead;
  noteLead: StepLead;
  main?: ReactNode;
}) {
  const locale = useLocale();
  const { fill } = order;
  const fillLine = t({
    en: "{n} at {price} on {date}",
    zh: "{date} 成交 {n} 股，价格 {price}",
  });
  return (
    <FlowBlock css={stack.item}>
      {order.fills.length === 0 ? null : (
        <div css={stack.tight}>
          <Text as="p" look="bodySmall" weight="semibold" measure="none">
            {t({
              en: "Filled so far: {filled} of {quantity} shares",
              zh: "已成交：{quantity} 股中的 {filled} 股",
            })
              .replace("{filled}", formatShares(order.filled))
              .replace("{quantity}", formatShares(order.quantity))}
          </Text>
          {order.fills.map((recorded, index) => (
            <Text
              key={`${recorded.filledOn}:${String(index)}`}
              as="p"
              look="caption"
              tone="muted"
              measure="none"
              numeric
            >
              {fillLine
                .replace("{n}", formatShares(recorded.quantity))
                .replace("{price}", formatPrice(recorded.price))
                .replace(
                  "{date}",
                  displayDate(recorded.filledOn, locale, "weekday"),
                )}
            </Text>
          ))}
        </div>
      )}
      <OrderNotes notes={order.notes} />
      <div css={cluster.tight}>
        {main}
        {fill === null ? null : (
          <Button
            look={main === undefined ? "primary" : "outline"}
            size="sm"
            icon={<CheckIcon weight="bold" />}
            {...fillLead}
          >
            {order.filled === 0
              ? t({ en: "Record a fill", zh: "录入成交" })
              : t({ en: "Record another fill", zh: "再录一笔成交" })}
          </Button>
        )}
        <LeaveNoteButton {...noteLead} />
      </div>
    </FlowBlock>
  );
}
