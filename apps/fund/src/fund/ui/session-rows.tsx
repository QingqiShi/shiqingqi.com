"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import type { ReactNode } from "react";
import type { TeamSession } from "../types.ts";
import type {
  SessionListItem,
  SessionSummaryItem,
} from "../views/load-session-list.ts";
import { displayDate } from "./display-date.ts";
import { FirstSentence, type TextOpening } from "./first-sentence.tsx";
import { LinkRow } from "./link-row.tsx";
import {
  SessionClosingText,
  type ClosingOpening,
} from "./session-closing-text.tsx";
import { sessionDate, sessionLabel } from "./session-label.ts";
import { sessionPagePath } from "./session-page-path.ts";
import { TeamSessionStatusBadge } from "./team-session-status-badge.tsx";

function SessionRow({
  session: { id, status },
  detail,
  children,
}: {
  session: Pick<TeamSession, "id" | "status">;
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <LinkRow
      path={sessionPagePath(id)}
      detail={detail}
      trailing={
        status === "closed" ? undefined : (
          <TeamSessionStatusBadge status={status} />
        )
      }
    >
      {children}
    </LinkRow>
  );
}

/** Sessions, each named by its day, with the first sentence of its summary. */
export function SessionSummaryRows({
  sessions,
}: {
  sessions: readonly (Omit<SessionSummaryItem, "closing"> & {
    closing: ClosingOpening;
  })[];
}) {
  const locale = useLocale();
  return (
    <List form="plain">
      {sessions.map((session) => (
        <SessionRow
          key={session.id}
          session={session}
          detail={
            session.closing === null ? undefined : (
              <SessionClosingText closing={session.closing} />
            )
          }
        >
          {displayDate(sessionDate(session), locale, "weekday")}
        </SessionRow>
      ))}
    </List>
  );
}

/** Sessions, each named by when it began, with the start of its minutes or else how many orders it placed. */
export function SessionRows({
  sessions,
}: {
  sessions: readonly (Omit<SessionListItem, "minutes"> & {
    minutes: TextOpening | null;
  })[];
}) {
  const locale = useLocale();
  const orders = {
    none: t({ en: "No orders", zh: "没有下单" }),
    one: t({ en: "1 order", zh: "下单 1 笔" }),
    many: t({ en: "{n} orders", zh: "下单 {n} 笔" }),
  };
  return (
    <List form="plain">
      {sessions.map((session) => (
        <SessionRow
          key={session.id}
          session={session}
          detail={
            session.minutes === null ? (
              (session.orders === 0
                ? orders.none
                : session.orders === 1
                  ? orders.one
                  : orders.many
              ).replace("{n}", String(session.orders))
            ) : (
              <FirstSentence of={session.minutes} />
            )
          }
        >
          {sessionLabel(session, locale, "dayYear")}
        </SessionRow>
      ))}
    </List>
  );
}
