import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { loadViewTitles } from "#src/fund/decisions/load-current-views.ts";
import { loadIdealPortfolio } from "#src/fund/decisions/load-ideal-portfolio.ts";
import { draftRow } from "#src/fund/drafts/draft-row.ts";
import { openPage, type DraftSearch } from "#src/fund/drafts/open-page.ts";
import { withDraftSummary } from "#src/fund/drafts/with-draft-summary.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { sessionDate } from "#src/fund/team-sessions/session-date.ts";
import { CouldNotWorkText } from "#src/fund/ui/could-not-work-text.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { IdealPortfolioView } from "#src/fund/ui/ideal-portfolio-view.tsx";
import { InterruptedCallout } from "#src/fund/ui/interrupted-callout.tsx";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { displayTime } from "#src/fund/ui/session-label.ts";
import { sessionPagePath } from "#src/fund/ui/session-page-path.ts";
import { SessionWritesList } from "#src/fund/ui/session-writes-list.tsx";
import { TeamSessionOrderList } from "#src/fund/ui/team-session-order-list.tsx";
import { TeamSessionStatusBadge } from "#src/fund/ui/team-session-status-badge.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import {
  hasWrites,
  loadSessionWrites,
} from "#src/fund/views/load-session-writes.ts";
import {
  loadTeamSession,
  type TeamSessionView,
} from "#src/fund/views/load-team-session.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

interface Props {
  params: Promise<{ locale: string; teamSessionId: string }>;
  searchParams: Promise<DraftSearch>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  validateLocale((await params).locale);
  return { title: t({ en: "Session", zh: "工作记录" }) };
}

/** What came of the session: the manager's summary, or why there is none. */
function Outcome({ view }: { view: TeamSessionView }) {
  const { teamSession, interruptNote, closing } = view;
  if (teamSession.status === "open") {
    return (
      <Text as="p" tone="muted">
        {t({
          en: "The manager writes its summary at the end.",
          zh: "收工时经理会写小结。",
        })}
      </Text>
    );
  }
  if (teamSession.status === "interrupted") {
    return (
      <InterruptedCallout
        title={t({
          en: "The session was interrupted",
          zh: "这次工作中断了",
        })}
        session={teamSession}
        note={interruptNote}
      />
    );
  }
  if (closing === null) {
    return (
      <Text as="p" tone="muted">
        {t({
          en: "This session left no summary.",
          zh: "这次工作没有留下小结。",
        })}
      </Text>
    );
  }
  return closing.kind === "couldNotWork" ? (
    <Callout intent="neutral">
      <CouldNotWorkText />
    </Callout>
  ) : (
    <TeamMarkdown>{closing.text}</TeamMarkdown>
  );
}

export default async function Page({ params, searchParams }: Props) {
  const { locale: rawLocale, teamSessionId } = await params;
  const locale = validateLocale(rawLocale);
  const draft = await openPage(
    locale,
    sessionPagePath(teamSessionId),
    searchParams,
  );
  const id = z.uuid().safeParse(teamSessionId);
  if (!id.success) notFound();
  const db = getFundDb();
  // Read before the session. When the team resumes between the two reads,
  // the stamp that the interrupted session's page watches still changes.
  const deskStamp = await loadDeskStamp(db, "session");
  const [stored, agentNames, ideal, writes] = await Promise.all([
    loadTeamSession(db, id.data, {
      provider: marketProviderFor(devLocalDbDir()),
    }),
    loadAgentNames(db),
    loadIdealPortfolio(db, id.data),
    loadSessionWrites(db, id.data),
  ]);
  if (stored === null) notFound();
  const ended = withDraftSummary(
    { ...stored.teamSession, closing: stored.closing },
    draftRow(draft, "summary"),
  );
  const view = { ...stored, teamSession: ended, closing: ended.closing };
  const { teamSession, orders, cancelled, closing } = view;
  const viewKeys = ideal?.viewWeights?.byView.map((entry) => entry.view) ?? [];
  const viewTitles = await loadViewTitles(db, viewKeys);
  const date = displayDate(sessionDate(teamSession), locale, "dayYear");
  const isLive = teamSession.status === "open";
  const roomPath = sessionPagePath(teamSession.id, "room");

  const seed = await loadTeamTextSeed(locale, {
    closing,
    orders,
    cancelled,
    ideal,
    viewTitles,
    writes,
    keys: [...viewKeys, ...writes.views.map((entry) => entry.name)].map(
      keyWords,
    ),
  });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={date} css={pageColumn.settings}>
        {teamSession.status === "closed" ? null : (
          <DeskWatcher page="session" stamp={deskStamp} />
        )}
        <PageHeader
          title={date}
          description={
            <MetaLine
              facts={[
                teamSession.status === "closed" ? null : (
                  <TeamSessionStatusBadge
                    key="status"
                    status={teamSession.status}
                  />
                ),
                t({ en: "{when} ET", zh: "美东 {when}" }).replace(
                  "{when}",
                  displayTime(teamSession.openedAt, locale),
                ),
              ]}
            />
          }
          actions={
            isLive || view.hasLog ? (
              <Button
                href={getLocalePath(roomPath, locale)}
                look={isLive ? "primary" : "outline"}
                size="sm"
                icon={<PlayIcon weight="bold" />}
              >
                {isLive
                  ? t({ en: "Watch live", zh: "看直播" })
                  : t({ en: "Watch the replay", zh: "看回放" })}
              </Button>
            ) : undefined
          }
        />
        <Outcome view={view} />
        {!hasWrites(writes) ? null : (
          <Section
            level={2}
            title={t({ en: "Written in this session", zh: "这次写的" })}
          >
            <SessionWritesList writes={writes} />
          </Section>
        )}
        {ideal === null ? null : (
          <IdealPortfolioView
            ideal={{
              items: ideal.items,
              rationale: ideal.rationale,
              viewWeights: ideal.viewWeights,
              differences: ideal.differences,
            }}
            viewTitles={viewTitles}
          />
        )}
        {isLive && orders.length === 0 ? null : (
          <Section level={2} title={t({ en: "Orders", zh: "订单" })}>
            {orders.length === 0 ? (
              <Text as="p" tone="muted">
                {t({
                  en: "No order was placed in this session.",
                  zh: "这次工作没有下单。",
                })}
              </Text>
            ) : (
              <TeamSessionOrderList orders={orders} agentNames={agentNames} />
            )}
          </Section>
        )}
        {cancelled.length === 0 ? null : (
          <Section
            level={2}
            title={t({
              en: "Earlier orders it cancelled",
              zh: "这次撤掉的旧订单",
            })}
          >
            <TeamSessionOrderList orders={cancelled} agentNames={agentNames} />
          </Section>
        )}
      </PageStack>
    </TeamTextSeed>
  );
}
