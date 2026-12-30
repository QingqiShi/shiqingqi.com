import { BroadcastIcon } from "@phosphor-icons/react/dist/ssr/Broadcast";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { List } from "@tuja/ui/components/list";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { openPage } from "#src/auth/open-page.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import { latestStartFailure } from "#src/fund/team-sessions/latest-start-failure.ts";
import { sessionDate } from "#src/fund/team-sessions/session-date.ts";
import { loadTeamStart } from "#src/fund/team-start/load-team-start.ts";
import { shownPlannedStarts } from "#src/fund/team-start/plan-start.ts";
import { latestStartRequest } from "#src/fund/team-start/request-start.ts";
import { DeskCallouts } from "#src/fund/ui/desk-callouts.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { WriteNoteButton } from "#src/fund/ui/investor-note-list.tsx";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { LiveOffice } from "#src/fund/ui/live-office.tsx";
import { ManagerSays } from "#src/fund/ui/manager-says.tsx";
import { OfficeStage } from "#src/fund/ui/office-stage.tsx";
import { PlannedSessions } from "#src/fund/ui/planned-sessions.tsx";
import { SessionDiary } from "#src/fund/ui/session-diary.tsx";
import { sessionPagePath } from "#src/fund/ui/session-page-path.ts";
import { StillOffice } from "#src/fund/ui/still-office.tsx";
import {
  ActionRow,
  TeamStartActions,
  TeamStartEmptyState,
} from "#src/fund/ui/team-start-actions.tsx";
import { diaryDays } from "#src/fund/views/diary-days.ts";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import {
  countInvestorNotes,
  loadInvestorNotes,
  NOTE_BUBBLE_CHARS,
} from "#src/fund/views/load-investor-notes.ts";
import {
  loadLatestTeamSession,
  type LatestTeamSession,
} from "#src/fund/views/load-latest-team-session.ts";
import {
  closingOpening,
  closingTexts,
  loadOpenings,
} from "#src/fund/views/load-openings.ts";
import {
  LATEST_SESSIONS,
  loadLatestSessions,
} from "#src/fund/views/load-session-list.ts";
import { loadTeamMeetingState } from "#src/fund/views/load-team-meeting-state.ts";
import { marketToday } from "#src/fund/views/market-today.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Manager", zh: "经理" }) };
}

/** Why the manager is not at work, as the whiteboard in its office says it, in one line or in two. */
function boardText(
  session: LatestTeamSession | null,
  today: string,
  worksAgainToday: boolean,
  locale: SupportedLocale,
): string {
  if (session === null) {
    return t({ en: "Not started\nyet", zh: "还没开过工" });
  }
  if (session.status === "interrupted") {
    return t({ en: "Interrupted", zh: "工作中断了" });
  }
  if (session.workedToday && worksAgainToday) {
    return t({ en: "Done\nfor now", zh: "先收工了" });
  }
  if (session.workedToday) {
    return t({ en: "Done\nfor today", zh: "今天已收工" });
  }
  if (isTradingDay(today)) {
    return t({ en: "Not started\ntoday", zh: "今天还没开工" });
  }
  const day = displayDate(sessionDate(session), locale, "weekday");
  return `${t({ en: "Last worked", zh: "上次工作" })}\n${day}`;
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await openPage(locale, "/manager");
  const db = getFundDb();
  const today = marketToday(new Date());
  const startRequest = latestStartRequest(db);
  // Read before the rest, so that a change between the reads still changes the stamp.
  const stamp = await loadDeskStamp(db, "manager", startRequest);
  const [
    session,
    sessions,
    teamStart,
    planned,
    startFailure,
    notes,
    noteCount,
    agentNames,
  ] = await Promise.all([
    loadLatestTeamSession(db, today),
    loadLatestSessions(db),
    startRequest.then((request) => loadTeamStart(db, request)),
    shownPlannedStarts(db),
    latestStartFailure(db),
    loadInvestorNotes(db, {
      archived: false,
      sessions: LATEST_SESSIONS,
      chars: NOTE_BUBBLE_CHARS,
    }),
    countInvestorNotes(db),
    loadAgentNames(db),
  ]);
  const team =
    session?.status === "open"
      ? await loadTeamMeetingState(db, session.id)
      : null;
  const { openingOf } = await loadOpenings(locale, {
    opened: closingTexts([
      session?.closing ?? null,
      ...sessions.latest.map(({ closing }) => closing),
    ]),
  });
  const worksAgainToday = planned.some(
    ({ state, startAt }) =>
      (state === "planned" || state === "due") &&
      marketToday(startAt) === today,
  );
  const board = boardText(session, today, worksAgainToday, locale);
  const plannedSeed = await loadTeamTextSeed(
    locale,
    planned.map(({ reason }) => reason),
  );
  const title = t({ en: "Manager", zh: "经理" });
  const older = sessions.current - sessions.latest.length;
  const days =
    session === null
      ? []
      : diaryDays({
          told: session,
          sessions: sessions.latest.map((entry) => ({
            ...entry,
            closing: closingOpening(entry.closing, openingOf),
          })),
          notes,
        });
  const waiting = notes.filter(({ deliveredAt }) => deliveredAt === null);
  const callouts = (
    <DeskCallouts
      desk={{ startFailure, latestTeamSession: session, agentNames }}
      locale={locale}
    />
  );
  return (
    <NavigationStack label={title} css={pageColumn.settings}>
      <h1 css={a11y.srOnly}>{title}</h1>
      <DeskWatcher page="manager" stamp={stamp} />
      {session === null ? (
        <div css={stack.item}>
          <OfficeStage>
            <StillOffice board={board} />
          </OfficeStage>
          {callouts}
          <TeamStartEmptyState start={teamStart}>
            <WriteNoteButton />
          </TeamStartEmptyState>
        </div>
      ) : team === null ? (
        <OfficeStage
          bubble={
            <ManagerSays
              session={{
                id: session.id,
                status: session.status,
                openedAt: session.openedAt,
                closing: closingOpening(session.closing, openingOf),
              }}
              orders={
                sessions.latest.find(({ id }) => id === session.id)?.orders ??
                null
              }
            />
          }
          under={
            <>
              {callouts}
              <TeamStartActions
                start={teamStart}
                resume={session.status === "interrupted" && !session.archived}
              >
                <WriteNoteButton />
              </TeamStartActions>
            </>
          }
        >
          <StillOffice board={board} />
        </OfficeStage>
      ) : (
        <LiveOffice key={session.id} teamSessionId={session.id} team={team}>
          {callouts}
          <ActionRow
            first={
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
            }
            second={<WriteNoteButton />}
          />
        </LiveOffice>
      )}
      <TeamTextSeed translations={plannedSeed}>
        <PlannedSessions sessions={planned} />
      </TeamTextSeed>
      {days.length === 0 && waiting.length === 0 ? null : (
        <SessionDiary days={days} waiting={waiting} />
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
        {noteCount === 0 ? null : (
          <LinkRow
            path="/manager/notes"
            detail={(noteCount === 1
              ? t({ en: "1 note", zh: "1 条" })
              : t({ en: "{n} notes", zh: "{n} 条" })
            ).replace("{n}", String(noteCount))}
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
