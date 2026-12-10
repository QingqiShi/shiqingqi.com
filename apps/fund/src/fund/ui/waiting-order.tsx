"use client";

import { t } from "@tuja/i18n";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { TeamSessionOrder } from "../views/load-team-session.ts";
import { OrderBadges } from "./order-badges.tsx";
import { orderName } from "./order-name.ts";
import { LeaveNoteButton, OrderNotes } from "./order-notes.tsx";
import { OrderReasons } from "./order-reasons.tsx";
import { OrderFigures } from "./order-summary.tsx";
import type { StepLead } from "./use-step-leads.ts";

/** An order that waits for the risk officer's sign-off, so the user must not place it yet. Shows its terms and its reasons. */
export function WaitingOrder({
  order,
  noteLead,
}: {
  order: TeamSessionOrder;
  noteLead: StepLead;
}) {
  return (
    <div css={stack.item}>
      <OrderBadges
        side={order.side}
        name={`${orderName(order)} · ${order.name}`}
        status={order.status}
      />
      <Text as="p" look="bodySmall" measure="none">
        {t({
          en: "This order is not open yet, so do not place it. It waits until the risk officer approves or vetoes it, the portfolio manager withdraws it, or its last day passes.",
          zh: "这笔订单还没有生效，先不要下单。它会一直等着，直到风控批准或否决、基金经理撤回，或者过了最后一天。",
        })}
      </Text>
      <OrderFigures order={order} outlook={order.outlook} ends />
      <OrderReasons order={order} />
      <FlowBlock css={stack.item}>
        <OrderNotes notes={order.notes} />
        <div>
          <LeaveNoteButton {...noteLead} />
        </div>
      </FlowBlock>
    </div>
  );
}
