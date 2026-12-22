import { BroadcastIcon } from "@phosphor-icons/react/dist/ssr/Broadcast";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { List } from "@tuja/ui/components/list";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import { latestStartFailure } from "#src/fund/team-sessions/latest-start-failure.ts";
import { loadTeamStart } from "#src/fund/team-start/load-team-start.ts";
import { latestStartRequest } from "#src/fund/team-start/request-start.ts";
import { DeskCallouts } from "#src/fund/ui/desk-callouts.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { WriteNoteButton } from "#src/fund/ui/investor-note-list.tsx";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { LiveOffice } from "#src/fund/ui/live-office.tsx";
import { ManagerPortrait } from "#src/fund/ui/manager-portrait.tsx";
import { sessionDate } from "#src/fund/ui/session-label.ts";
import { sessionPagePath } from "#src/fund/ui/session-page-path.ts";
import { SessionSummaryRows } from "#src/fund/ui/session-rows.tsx";
import {
  TeamStartActions,
  TeamStartEmptyState,
} from "#src/fund/ui/team-start-actions.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import { countInvestorNotes } from "#src/fund/views/load-investor-notes.ts";
import {
  loadLatestTeamSession,
  type LatestTeamSession,
} from "#src/fund/views/load-latest-team-session.ts";
import {
  closingOpening,
  closingTexts,
  loadOpenings,
} from "#src/fund/views/load-openings.ts";
import { loadLatestSessions } from "#src/fund/views/load-session-list.ts";
import { loadTeamMeetingState } from "#src/fund/views/load-team-meeting-state.ts";
import { marketToday } from "#src/fund/views/market-today.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Manager", zh: "经理" }) };
}

/** What the manager does now, in a few words. */
function statusText(
  session: LatestTeamSession,
  today: string,
  locale: SupportedLocale,
): string {
  if (session.status === "open") {
    return t({ en: "Working now", zh: "正在工作" });
  }
  if (session.status === "interrupted") {
    return t({ en: "Interrupted", zh: "工作中断了" });
  }
  if (session.workedToday) {
    return t({ en: "Done for today", zh: "今天已收工" });
  }
  if (isTradingDay(today)) {
    return t({ en: "Not started today", zh: "今天还没有开工" });
  }
  return t({ en: "Last worked {date}", zh: "上次工作：{date}" }).replace(
    "{date}",
    displayDate(sessionDate(session), locale, "weekday"),
  );
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/manager");
  const db = getFundDb();
  const today = marketToday(new Date());
  const startRequest = latestStartRequest(db);
  // Read before the rest, so that a change between the reads still changes the stamp.
  const stamp = await loadDeskStamp(db, "manager", startRequest);
  const [session, sessions, teamStart, startFailure, notes, agentNames] =
    await Promise.all([
      loadLatestTeamSession(db, today),
      loadLatestSessions(db),
      startRequest.then((request) => loadTeamStart(db, request)),
      latestStartFailure(db),
      countInvestorNotes(db),
      loadAgentNames(db),
    ]);
  const isLive = session?.status === "open";
  const team = isLive ? await loadTeamMeetingState(db, session.id) : null;
  const { openingOf } = await loadOpenings(locale, {
    opened: closingTexts(sessions.latest.map(({ closing }) => closing)),
  });
  const title = t({ en: "Manager", zh: "经理" });
  const older = sessions.current - sessions.latest.length;
  return (
    <NavigationStack label={title} css={pageColumn.settings}>
      <DeskWatcher page="manager" stamp={stamp} />
      <DeskCallouts
        desk={{ startFailure, latestTeamSession: session, agentNames }}
        locale={locale}
      />
      {session === null ? (
        <>
          <PageHeader title={title} actions={<WriteNoteButton />} />
          <TeamStartEmptyState start={teamStart} />
        </>
      ) : (
        <div css={stack.item}>
          <div css={row.item}>
            {isLive ? null : <ManagerPortrait width={4.5} pose="idle" />}
            <div>
              <PageHeader
                title={title}
                description={statusText(session, today, locale)}
              />
            </div>
          </div>
          {team === null ? null : (
            <LiveOffice
              key={session.id}
              teamSessionId={session.id}
              team={team}
            />
          )}
          <TeamStartActions
            start={isLive ? undefined : teamStart}
            resume={session.status === "interrupted" && !session.archived}
          >
            {isLive ? (
              <Button
                href={getLocalePath(
                  sessionPagePath(session.id, "room"),
                  locale,
                )}
                look="primary"
                icon={<BroadcastIcon weight="bold" />}
              >
                {t({ en: "Watch live", zh: "看直播" })}
              </Button>
            ) : null}
            <WriteNoteButton />
          </TeamStartActions>
          {notes.waiting === 0 ? null : (
            <Text as="p" look="bodySmall" tone="muted">
              {(notes.waiting === 1
                ? t({
                    en: "1 note waits for the next session.",
                    zh: "有 1 条留言等下次开工。",
                  })
                : t({
                    en: "{n} notes wait for the next session.",
                    zh: "有 {n} 条留言等下次开工。",
                  })
              ).replace("{n}", String(notes.waiting))}
            </Text>
          )}
        </div>
      )}
      {sessions.latest.length === 0 ? null : (
        <Section
          level={2}
          title={t({ en: "What it did each day", zh: "每天做了什么" })}
        >
          <SessionSummaryRows
            sessions={sessions.latest.map((entry) => ({
              ...entry,
              closing: closingOpening(entry.closing, openingOf),
            }))}
          />
        </Section>
      )}
      <List form="plain">
        {older === 0 ? null : (
          <LinkRow
            path="/manager/sessions"
            detail={sessionCount(sessions.current)}
          >
            {t({ en: "Every session", zh: "全部工作记录" })}
          </LinkRow>
        )}
        {notes.all === 0 ? null : (
          <LinkRow
            path="/manager/notes"
            detail={(notes.all === 1
              ? t({ en: "1 note", zh: "1 条" })
              : t({ en: "{n} notes", zh: "{n} 条" })
            ).replace("{n}", String(notes.all))}
          >
            {t({ en: "Your notes", zh: "你的留言" })}
          </LinkRow>
        )}
        <LinkRow
          path="/files"
          detail={t({
            en: "Notes, scripts and research",
            zh: "笔记、脚本和研究资料",
          })}
        >
          {t({ en: "Files", zh: "文件" })}
        </LinkRow>
        {sessions.former === 0 ? null : (
          <LinkRow
            path="/manager/former"
            detail={sessionCount(sessions.former)}
          >
            {t({ en: "The former team", zh: "前一个团队" })}
          </LinkRow>
        )}
      </List>
    </NavigationStack>
  );
}

function sessionCount(n: number): string {
  return (
    n === 1
      ? t({ en: "1 session", zh: "1 次工作" })
      : t({ en: "{n} sessions", zh: "{n} 次工作" })
  ).replace("{n}", String(n));
}
