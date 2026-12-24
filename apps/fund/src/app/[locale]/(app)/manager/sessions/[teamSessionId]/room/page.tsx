import { ChatsIcon } from "@phosphor-icons/react/dist/ssr/Chats";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { Heading } from "@tuja/ui/components/heading";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { controlHeight, safeArea, space } from "@tuja/ui/tokens.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { loadLiveEvents } from "#src/fund/runner-events/load-live-events.ts";
import { loadReplayEvents } from "#src/fund/runner-events/load-replay-events.ts";
import { sessionDate } from "#src/fund/team-sessions/session-date.ts";
import { loadSessionWork } from "#src/fund/transcripts/load-session-work.ts";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { displayTime } from "#src/fund/ui/session-label.ts";
import { sessionPagePath } from "#src/fund/ui/session-page-path.ts";
import { SessionView } from "#src/fund/ui/session-view.tsx";
import { TeamSessionStatusBadge } from "#src/fund/ui/team-session-status-badge.tsx";
import {
  loadOrdersStamp,
  loadReplayAgents,
} from "#src/fund/views/load-live-message-log.ts";
import { loadSessionLog } from "#src/fund/views/load-session-log.ts";
import { managerAlone, teamAt } from "#src/fund/views/team-at.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

const styles = stylex.create({
  top: {
    paddingBlockStart: `calc(${space._4} + ${safeArea.blockStart} + ${controlHeight.md} + ${space._0})`,
  },
});

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Replay", zh: "回放" }) };
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; teamSessionId: string }>;
}) {
  const { locale: rawLocale, teamSessionId } = await params;
  const locale = validateLocale(rawLocale);
  await requirePageSession(locale, sessionPagePath(teamSessionId, "room"));
  const id = z.uuid().safeParse(teamSessionId);
  if (!id.success) notFound();
  const db = getFundDb();
  const view = await loadSessionLog(db, id.data);
  if (view === null) notFound();
  const { teamSession } = view;
  const date = displayDate(sessionDate(teamSession), locale, "dayYear");
  const isLive = teamSession.status === "open";
  const blobs = fundBlobStore();
  const [sessionAgents, events, orders, liveEvents] = await Promise.all([
    loadReplayAgents(db),
    isLive ? [] : loadReplayEvents(blobs, id.data),
    isLive ? loadOrdersStamp(db, id.data) : "",
    isLive ? loadLiveEvents(blobs, id.data) : null,
  ]);
  const pm = managerAlone(
    teamAt(sessionAgents, teamSession.openedAt.toISOString()),
  );
  const work =
    isLive || pm === null ? [] : await loadSessionWork(blobs, id.data, pm);
  const heading = (
    <>
      <Heading level={1} look="h4">
        {date}
      </Heading>
      <MetaLine
        facts={[
          teamSession.status === "closed" ? null : (
            <TeamSessionStatusBadge key="status" status={teamSession.status} />
          ),
          t({ en: "{when} ET", zh: "美东 {when}" }).replace(
            "{when}",
            displayTime(teamSession.openedAt, locale),
          ),
        ]}
      />
    </>
  );

  const seed = await loadTeamTextSeed(locale, {
    messageLog: view.messageLog,
    events,
    liveEvents,
    work: work ?? [],
  });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={date} css={pageColumn.list} flush hidesTabBar>
        {!isLive && view.messageLog.length === 0 ? (
          <div css={[pageColumn.base, stack.item, styles.top]}>
            <div>{heading}</div>
            <EmptyState
              icon={<ChatsIcon weight="bold" />}
              title={t({ en: "Nothing logged yet", zh: "还没有记录" })}
            />
          </div>
        ) : (
          <SessionView
            header={heading}
            teamSessionId={teamSession.id}
            messageLog={view.messageLog}
            agents={sessionAgents}
            live={isLive ? { orders, events: liveEvents } : null}
            events={events}
            work={work}
          />
        )}
      </PageStack>
    </TeamTextSeed>
  );
}
