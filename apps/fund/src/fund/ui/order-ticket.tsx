"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Callout } from "@tuja/ui/components/callout";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { TicketView } from "../views/load-desk.ts";
import { OrderActionsRow } from "./order-actions-row.tsx";
import { OrderBadges } from "./order-badges.tsx";
import { OrderReasons } from "./order-reasons.tsx";
import { OrderFigures } from "./order-summary.tsx";
import { sessionLabel } from "./session-label.ts";
import { useAgentName } from "./use-agent-name.ts";
import type { StepLead } from "./use-step-leads.ts";

/**
 * One order, for the user to place with the broker and to record fills on.
 * It shows its figures, the fund after it fills, who signed it and when, the
 * reasons one tap away, the fills and notes so far, and the buttons to
 * record a fill and leave a note.
 */
export function OrderTicket({
  ticket,
  agentNames,
  fillLead,
  noteLead,
}: {
  ticket: TicketView;
  agentNames: AgentNames;
  fillLead: StepLead;
  noteLead: StepLead;
}) {
  const locale = useLocale();
  const agentName = useAgentName(agentNames);
  return (
    <div css={stack.item}>
      <OrderBadges
        side={ticket.side}
        name={ticket.name}
        status={ticket.expired ? "expired" : undefined}
      />
      {ticket.expired ? (
        <Callout intent="neutral">
          {t({
            en: "This order is no longer open at your broker. If some of it filled before it ended and you have not recorded the fill, record it.",
            zh: "这笔订单在券商处已经失效。如果到期前有成交还没录入，可以补录。",
          })}
        </Callout>
      ) : null}
      <OrderFigures
        order={ticket}
        outlook={ticket.outlook}
        ends={!ticket.expired}
      />
      <Text as="p" look="caption" tone="muted" measure="none">
        <MetaLine
          facts={[
            ticket.signedBy === null
              ? null
              : t({ en: "Signed by {name}", zh: "{name} 签字" }).replace(
                  "{name}",
                  () => agentName(ticket.signedBy ?? ""),
                ),
            ticket.approvedAt === null
              ? null
              : t({ en: "Approved {when}", zh: "批准于 {when}" }).replace(
                  "{when}",
                  sessionLabel(
                    { openedAt: new Date(ticket.approvedAt) },
                    locale,
                  ),
                ),
          ]}
        />
      </Text>
      <OrderReasons order={ticket} />
      <OrderActionsRow order={ticket} fillLead={fillLead} noteLead={noteLead} />
    </div>
  );
}
