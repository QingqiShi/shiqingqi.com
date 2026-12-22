"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import type { SessionListItem } from "../views/load-session-list.ts";
import { FirstSentence, type TextOpening } from "./first-sentence.tsx";
import { LinkRow } from "./link-row.tsx";
import { sessionLabel } from "./session-label.ts";
import { sessionPagePath } from "./session-page-path.ts";
import { TeamSessionStatusBadge } from "./team-session-status-badge.tsx";
import { useOrdersText } from "./use-orders-text.ts";

/** Sessions, each named by when it began, with the start of its minutes or else how many orders it placed. */
export function SessionRows({
  sessions,
}: {
  sessions: readonly (Omit<SessionListItem, "minutes"> & {
    minutes: TextOpening | null;
  })[];
}) {
  const locale = useLocale();
  const ordersText = useOrdersText();
  const noOrders = t({ en: "No orders", zh: "没有下单" });
  return (
    <List form="plain">
      {sessions.map((session) => (
        <LinkRow
          key={session.id}
          path={sessionPagePath(session.id)}
          detail={
            session.minutes !== null ? (
              <FirstSentence of={session.minutes} />
            ) : session.orders === 0 ? (
              noOrders
            ) : (
              ordersText(session.orders)
            )
          }
          trailing={
            session.status === "closed" ? undefined : (
              <TeamSessionStatusBadge status={session.status} />
            )
          }
        >
          {sessionLabel(session, locale, "dayYear")}
        </LinkRow>
      ))}
    </List>
  );
}
