"use client";

import { t } from "@tuja/i18n";
import { Card } from "@tuja/ui/components/card";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { TeamSessionOrder } from "../views/load-team-session.ts";
import { NoteButton, OrderNotes, useNoteTitle } from "./order-notes.tsx";
import { OrderReasons } from "./order-reasons.tsx";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { OrderSummary } from "./order-summary.tsx";
import { useAgentName } from "./use-agent-name.ts";

function OrderCard({
  order,
  agentNames,
}: {
  order: TeamSessionOrder;
  agentNames: AgentNames;
}) {
  const agentName = useAgentName(agentNames);
  const noteTitle = useNoteTitle();
  const signoff =
    order.signedBy !== null
      ? (order.signoffVerdict === "veto"
          ? t({ en: "Vetoed by {name}", zh: "{name} 否决" })
          : t({ en: "Approved by {name}", zh: "{name} 签字批准" })
        ).replace("{name}", agentName(order.signedBy))
      : order.status === "withdrawn"
        ? t({ en: "Not signed by the risk officer", zh: "风控没有签字" })
        : null;
  return (
    <Card>
      <div css={stack.item}>
        <OrderSummary
          order={order}
          outlook={order.outlook}
          status={<OrderStatusBadge status={order.status} />}
          ends={order.status === "proposed" || order.status === "open"}
        />
        {signoff === null ? null : (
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
            <NoteButton orderId={order.id} title={noteTitle(order)} />
          </div>
        </FlowBlock>
      </div>
    </Card>
  );
}

/** The orders of a team session, each with its outcome, who signed it and why it was placed. */
export function TeamSessionOrderList({
  orders,
  agentNames,
}: {
  orders: readonly TeamSessionOrder[];
  agentNames: AgentNames;
}) {
  return (
    <div css={stack.item}>
      {orders.map((order) => (
        <OrderCard key={order.id} order={order} agentNames={agentNames} />
      ))}
    </div>
  );
}
