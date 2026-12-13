"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { NotebookIcon } from "@phosphor-icons/react/dist/ssr/Notebook";
import { ReceiptIcon } from "@phosphor-icons/react/dist/ssr/Receipt";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { Section } from "@tuja/ui/components/section";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { meetingStateOf } from "../message-log/meeting-state-of.ts";
import type { TeamStart } from "../team-start/types.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { DeskView, LatestTeamSession } from "../views/load-desk.ts";
import { agentLooks } from "./agent-looks.ts";
import { displayDate } from "./display-date.ts";
import { LiveStatus } from "./live-status.tsx";
import { displayTime, sessionDate } from "./session-label.ts";
import { SessionRoom } from "./session-room.tsx";
import { TeamExpensesList } from "./team-expenses-list.tsx";
import { TeamStartActions } from "./team-start-actions.tsx";
import { useLiveSession } from "./use-live-session.ts";

type Session = Pick<
  LatestTeamSession,
  | "id"
  | "status"
  | "minutes"
  | "openedAt"
  | "closedAt"
  | "archived"
  | "pmCouldNotWork"
  | "team"
>;

/**
 * The team in its office: live while a session runs, and still once it is
 * over. Under the room are a line on what came of the session and links to
 * its minutes and its replay. While no session runs, `start` gives the
 * control that starts the team.
 */
export function TeamCard({
  session,
  today,
  start,
  expenses,
  agentNames,
}: {
  session: Session;
  today: string;
  start?: TeamStart;
  expenses: DeskView["teamExpenses"];
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  // The text itself, so that the sheet keeps showing it when a new session begins while the user reads.
  const [reading, setReading] = useState<string | null>(null);
  const [readingExpenses, setReadingExpenses] = useState(false);
  const { minutes } = session;
  const isLive = session.status === "open";

  return (
    <Section level={2} look="heading" title={t({ en: "Team", zh: "团队" })}>
      <Card padding="sm">
        <div css={stack.item}>
          <LiveRoom
            key={`${session.id}:${session.status}`}
            session={session}
            today={today}
          />
          {session.status === "closed" && minutes === null ? (
            <Text as="p" look="bodySmall" tone="muted" measure="none">
              {session.pmCouldNotWork
                ? t({
                    en: "The portfolio manager could not work in this session, so there are no minutes.",
                    zh: "基金经理这次没能工作，所以没有会议纪要。",
                  })
                : t({
                    en: "The portfolio manager wrote no minutes for this session.",
                    zh: "这次工作基金经理没有写会议纪要。",
                  })}
            </Text>
          ) : null}
          <TeamStartActions
            start={start}
            resume={session.status === "interrupted" && !session.archived}
          >
            {minutes === null || isLive ? null : (
              <Button
                look="outline"
                size="sm"
                icon={<NotebookIcon weight="bold" />}
                onClick={() => {
                  setReading(minutes);
                }}
              >
                {t({ en: "Minutes", zh: "会议纪要" })}
              </Button>
            )}
            {Object.keys(expenses.toDate).length === 0 ? null : (
              <Button
                look="ghost"
                size="sm"
                icon={<ReceiptIcon weight="bold" />}
                onClick={() => {
                  setReadingExpenses(true);
                }}
              >
                {t({ en: "Expenses", zh: "费用" })}
              </Button>
            )}
            <Button
              href={getLocalePath(`/journal/${session.id}`, locale)}
              look={isLive ? "outline" : "ghost"}
              size="sm"
              icon={<ArrowRightIcon weight="bold" />}
            >
              {isLive
                ? t({ en: "Watch live", zh: "看直播" })
                : t({ en: "Replay", zh: "看回放" })}
            </Button>
          </TeamStartActions>
        </div>
      </Card>
      <Sheet
        isOpen={reading !== null}
        onClose={() => {
          setReading(null);
        }}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={t({ en: "Minutes", zh: "会议纪要" })}
      >
        <TeamMarkdown>{reading ?? ""}</TeamMarkdown>
      </Sheet>
      <Sheet
        isOpen={readingExpenses}
        onClose={() => {
          setReadingExpenses(false);
        }}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={t({ en: "Team expenses", zh: "团队费用" })}
      >
        <TeamExpensesList expenses={expenses} agentNames={agentNames} />
      </Sheet>
    </Section>
  );
}

/**
 * The room and the line under it. Its key is the session and its status, so
 * that it starts again when either changes: the live view starts from what the
 * page was rendered with.
 */
function LiveRoom({ session, today }: { session: Session; today: string }) {
  const locale = useLocale();
  const [first] = useState(session.team);
  const { live } = first;
  const {
    agents,
    shown,
    now,
    working,
    contexts,
    subagents,
    ended,
    quietMinutes,
  } = useLiveSession({
    teamSessionId: session.id,
    messageLog: [],
    after: live?.after ?? 0,
    agents: first.agents,
    live,
  });
  const pm = agents.find((agent) => agent.role === "pm")?.id;

  const day = sessionDate(session);
  const dayText =
    day === today
      ? t({ en: "Today", zh: "今天" })
      : displayDate(day, locale, "weekday");
  const began = displayTime(session.openedAt, locale);
  const span =
    session.closedAt === null
      ? began
      : `${began}–${displayTime(session.closedAt, locale)}`;
  const meetings =
    first.meetings +
    shown.filter(({ kind }) => kind === "meeting_start").length;
  const { orders } = session.team;
  const facts = [
    `${dayText} ${span}${t({ en: " ET", zh: "（美东）" })}`,
    meetings === 0
      ? null
      : meetings === 1
        ? t({ en: "1 meeting", zh: "开会 1 次" })
        : t({ en: "{n} meetings", zh: "开会 {n} 次" }).replace(
            "{n}",
            String(meetings),
          ),
    orders === 0
      ? t({ en: "no orders", zh: "没有下单" })
      : orders === 1
        ? t({ en: "1 order", zh: "下单 1 笔" })
        : t({ en: "{n} orders", zh: "下单 {n} 笔" }).replace(
            "{n}",
            String(orders),
          ),
  ].filter((fact) => fact !== null);

  return (
    <>
      <SessionRoom
        agents={agents.filter((agent) => !agent.dismissed)}
        looks={agentLooks(agents)}
        meetingState={meetingStateOf(shown, pm, first.meetingState)}
        now={now}
        working={working}
        contexts={contexts}
        subagents={subagents}
      />
      {live === null ? null : (
        <LiveStatus ended={ended} quietMinutes={quietMinutes} />
      )}
      <Text as="p" look="bodySmall" tone="muted" measure="none">
        {facts.join(" · ")}
      </Text>
    </>
  );
}
