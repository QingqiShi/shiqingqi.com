"use client";

import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { TeamSessionOrder } from "../views/load-team-session.ts";
import { CancelReason } from "./cancelled-order.tsx";
import { OrderFigures } from "./order-figures.tsx";
import { NoteButton, OrderNotes, useNoteTitle } from "./order-notes.tsx";
import { OrderReasons } from "./order-reasons.tsx";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { useAgentName } from "./use-agent-name.ts";
import { useOrderWords } from "./use-order-words.ts";

function OrderCard({
  order,
  agentNames,
}: {
  order: TeamSessionOrder;
  agentNames: AgentNames;
}) {
  const agentName = useAgentName(agentNames);
  const noteTitle = useNoteTitle();
  const words = useOrderWords();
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
    <Disclosure
      summary={
        <span css={cluster.tight}>
          {words(order)}
          <OrderStatusBadge status={order.status} />
        </span>
      }
    >
      <div css={stack.item}>
        <OrderFigures
          order={order}
          outlook={order.outlook}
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
            {order.status === "withdrawn" ? (
              <TeamText>{order.statusNote}</TeamText>
            ) : (
              order.statusNote
            )}
          </Text>
        )}
        {order.cancelReason === null ? null : (
          <CancelReason reason={order.cancelReason} />
        )}
        <OrderReasons order={order} />
        <FlowBlock css={stack.item}>
          <OrderNotes notes={order.notes} />
          <div>
            <NoteButton orderId={order.id} title={noteTitle(order)} />
          </div>
        </FlowBlock>
      </div>
    </Disclosure>
  );
}

/** The orders of a team session, each a line that opens to its outcome, who signed it and why it was placed. */
export function TeamSessionOrderList({
  orders,
  agentNames,
}: {
  orders: readonly TeamSessionOrder[];
  agentNames: AgentNames;
}) {
  return (
    <div>
      {orders.map((order) => (
        <OrderCard key={order.id} order={order} agentNames={agentNames} />
      ))}
    </div>
  );
}
