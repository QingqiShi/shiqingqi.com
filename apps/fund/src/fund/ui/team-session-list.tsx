"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { useTeamTexts } from "#src/translation/use-team-texts.ts";
import type { TeamSessionListItem } from "../views/load-journal.ts";
import { sessionLabel } from "./session-label.ts";
import { TeamSessionStatusBadge } from "./team-session-status-badge.tsx";

/** The first line of a markdown text, without the marks of a heading, a list item or emphasis. */
function firstLine(markdown: string): string {
  const line =
    markdown
      .split("\n")
      .map((text) => text.trim())
      .find((text) => text !== "") ?? "";
  return line.replace(/^(#+|[-*+]|\d+\.)\s+/, "").replaceAll(/[*_`]/g, "");
}

function TeamSessionRow({ teamSession }: { teamSession: TeamSessionListItem }) {
  const locale = useLocale();
  const { minutes } = teamSession;
  const shownMinutes = useTeamTexts(minutes === null ? [] : [minutes]);
  const orders =
    teamSession.orders === 0
      ? t({ en: "No orders", zh: "没有订单" })
      : t({ en: "{n} orders", zh: "{n} 笔订单" }).replace(
          "{n}",
          String(teamSession.orders),
        );
  return (
    <ListRow
      href={getLocalePath(`/journal/${teamSession.id}`, locale)}
      linkComponent={TabViewLink}
      detail={minutes === null ? orders : firstLine(shownMinutes[0].text)}
      trailing={
        teamSession.status === "closed" ? undefined : (
          <TeamSessionStatusBadge status={teamSession.status} />
        )
      }
    >
      {sessionLabel(teamSession, locale, "dayYear")}
    </ListRow>
  );
}

/** The sessions, each a link to its minutes and message log. */
export function TeamSessionList({
  teamSessions,
}: {
  teamSessions: readonly TeamSessionListItem[];
}) {
  return (
    <List>
      {teamSessions.map((teamSession) => (
        <TeamSessionRow key={teamSession.id} teamSession={teamSession} />
      ))}
    </List>
  );
}
