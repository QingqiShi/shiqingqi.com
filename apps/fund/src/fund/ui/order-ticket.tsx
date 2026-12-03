"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Card } from "@tuja/ui/components/card";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { TicketView } from "../views/load-desk.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import { OrderActionsRow } from "./order-actions-row.tsx";
import { OrderReasons } from "./order-reasons.tsx";
import { OrderStatusBadge } from "./order-status-badge.tsx";
import { OrderSummary } from "./order-summary.tsx";
import { sessionLabel } from "./session-label.ts";
import { useSeatName } from "./use-seat-name.ts";

/**
 * One order for the owner to place with the broker or to record fills on:
 * its figures, the fund after it fills, who signed it and when, and why, one
 * tap away; the fills and notes so far, and the buttons to record a fill
 * and leave a note.
 */
export function OrderTicket({
  ticket,
  seatNames,
}: {
  ticket: TicketView;
  seatNames: SeatNames;
}) {
  const locale = useLocale();
  const seatName = useSeatName(seatNames);
  return (
    <Card>
      <div css={stack.item}>
        <OrderSummary
          order={ticket}
          outlook={ticket.outlook}
          status={
            ticket.expired ? <OrderStatusBadge status="expired" /> : undefined
          }
          ends={!ticket.expired}
        />
        <Text as="p" look="caption" tone="muted" measure="none">
          <MetaLine
            facts={[
              ticket.signedBy === null
                ? null
                : t({ en: "Signed by {name}", zh: "{name} 签字" }).replace(
                    "{name}",
                    () => seatName(ticket.signedBy ?? ""),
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
        <OrderActionsRow order={ticket} />
      </div>
    </Card>
  );
}
