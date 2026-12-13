"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import type { CancelledOrderView } from "../views/load-desk.ts";
import { OrderActionsRow } from "./order-actions-row.tsx";
import { OrderBadges } from "./order-badges.tsx";
import { OrderFigures } from "./order-summary.tsx";
import type { StepLead } from "./use-step-leads.ts";

/** Why the portfolio manager cancelled an order. */
export function CancelReason({ reason }: { reason: string }) {
  const { text } = useTeamText(reason);
  return (
    <Text as="p" look="bodySmall" tone="muted" verbatim>
      {t({
        en: "Why it was cancelled: {reason}",
        zh: "撤单原因：{reason}",
      }).replace("{reason}", () => text)}
    </Text>
  );
}

/** An order that the PM cancelled after it opened. It tells the user to cancel it at the broker too, and to record a fill if the order filled first. */
export function CancelledOrder({
  order,
  fillLead,
  noteLead,
}: {
  order: CancelledOrderView;
  fillLead: StepLead;
  noteLead: StepLead;
}) {
  return (
    <div css={stack.item}>
      <OrderBadges side={order.side} name={order.name} status="cancelled" />
      <Text as="p" look="bodySmall" measure="none">
        {t({
          en: "The portfolio manager cancelled this order after it opened. If you placed it at your broker, cancel it there. If some of it filled before the cancel, record the fill as usual.",
          zh: "这笔订单生效后被基金经理撤单。如果你已经在券商处下了单，请在那里撤单；如果撤单前已经有成交，照常录入成交。",
        })}
      </Text>
      <OrderFigures order={order} ends={false} />
      {order.reason === null ? null : <CancelReason reason={order.reason} />}
      <OrderActionsRow order={order} fillLead={fillLead} noteLead={noteLead} />
    </div>
  );
}
