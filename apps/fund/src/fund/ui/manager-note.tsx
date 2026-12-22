"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import type { ReactNode } from "react";
import type { TeamSession } from "../types.ts";
import { displayDate } from "./display-date.ts";
import { ManagerPortrait } from "./manager-portrait.tsx";
import {
  SessionClosingText,
  type ClosingOpening,
} from "./session-closing-text.tsx";
import { sessionDate } from "./session-label.ts";
import { sessionPagePath } from "./session-page-path.ts";

type Session = Pick<TeamSession, "id" | "status" | "openedAt"> & {
  closing: ClosingOpening;
};

function Frame({
  path,
  isDestination = false,
  isWorking = false,
  note,
  missed,
  children,
}: {
  path: string;
  /** Whether `path` is one of the places in the tab bar. */
  isDestination?: boolean;
  isWorking?: boolean;
  note?: string;
  missed?: string;
  children: ReactNode;
}) {
  return (
    <List form="plain">
      <ListRow
        wrap
        href={getLocalePath(path, useLocale())}
        linkComponent={isDestination ? TabViewLink : RouterLink}
        leading={
          <ManagerPortrait width={3} pose={isWorking ? "think" : "idle"} />
        }
        detail={note}
        extra={missed}
      >
        {children}
      </ListRow>
    </List>
  );
}

/**
 * What the portfolio manager says in one sentence, from its latest session,
 * which a press opens. While a session runs, it says so. `missedToday` says
 * that today is a trading day on which the team has not worked.
 */
export function ManagerNote({
  session,
  today,
  missedToday,
}: {
  session: Session | null;
  today: string;
  missedToday: boolean;
}) {
  const locale = useLocale();
  const manager = t({ en: "The manager, {when}", zh: "经理，{when}" });
  const todayWord = t({ en: "today", zh: "今天" });
  const missed = t({
    en: "The team has not started today.",
    zh: "今天团队还没有开工。",
  });
  const watch = t({ en: "Watch it live", zh: "点开看直播" });
  if (session === null) {
    return (
      <Frame path="/manager" isDestination>
        {t({
          en: "The team has not worked yet. Open the manager to start it.",
          zh: "团队还没有开过工，去经理那里开工。",
        })}
      </Frame>
    );
  }
  if (session.status === "open") {
    return (
      <Frame path={sessionPagePath(session.id, "room")} isWorking note={watch}>
        {t({ en: "The team is working now.", zh: "团队正在工作。" })}
      </Frame>
    );
  }
  const day = sessionDate(session);
  const said = manager.replace(
    "{when}",
    day === today ? todayWord : displayDate(day, locale, "weekday"),
  );
  return (
    <Frame
      path={sessionPagePath(session.id)}
      note={said}
      missed={missedToday ? missed : undefined}
    >
      {session.status === "interrupted" ? (
        t({
          en: "The latest session was interrupted.",
          zh: "最近一次工作中断了。",
        })
      ) : session.closing === null ? (
        t({
          en: "The latest session left no summary.",
          zh: "最近一次工作没有留下小结。",
        })
      ) : (
        <SessionClosingText closing={session.closing} />
      )}
    </Frame>
  );
}
