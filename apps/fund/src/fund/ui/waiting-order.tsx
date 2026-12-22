"use client";

import { t } from "@tuja/i18n";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { TeamSessionOrder } from "../views/load-team-session.ts";
import { OrderBadges } from "./order-badges.tsx";
import { OrderFigures } from "./order-figures.tsx";
import { orderName } from "./order-name.ts";
import { LeaveNoteButton, OrderNotes } from "./order-notes.tsx";
import { OrderReasons } from "./order-reasons.tsx";
import type { StepLead } from "./use-step-leads.ts";

/** An order proposed before orders went straight to the trading desk, which can no longer open, so the user must not place it. Shows its terms and its reasons. */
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
          en: "The portfolio manager proposed this order while orders still needed the risk officer's sign-off. No one signs orders any more, so it will not open: do not place it. It stays in the to-do until the portfolio manager cancels it or its last day passes.",
          zh: "这笔订单是在订单还需要风控签字时提议的。现在不再有人签字，所以它不会生效，不要下单。它会留在这里，直到基金经理撤回，或者过了最后一天。",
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
