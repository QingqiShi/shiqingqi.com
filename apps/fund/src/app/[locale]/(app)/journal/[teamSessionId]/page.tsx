import { ChatsIcon } from "@phosphor-icons/react/dist/ssr/Chats";
import { ReceiptIcon } from "@phosphor-icons/react/dist/ssr/Receipt";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Callout } from "@tuja/ui/components/callout";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { Heading } from "@tuja/ui/components/heading";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { controlHeight, rhythm, safeArea, space } from "@tuja/ui/tokens.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { loadViewTitles } from "#src/fund/decisions/load-current-views.ts";
import { loadIdealPortfolio } from "#src/fund/decisions/load-ideal-portfolio.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { loadLiveEvents } from "#src/fund/runner-events/load-live-events.ts";
import { loadReplayEvents } from "#src/fund/runner-events/load-replay-events.ts";
import { ClosingTitle, CouldNotWorkText } from "#src/fund/ui/closing-title.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { IdealPortfolioView } from "#src/fund/ui/ideal-portfolio-view.tsx";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { displayTime, sessionDate } from "#src/fund/ui/session-label.ts";
import { SessionView } from "#src/fund/ui/session-view.tsx";
import { SessionWritesList } from "#src/fund/ui/session-writes-list.tsx";
import { TeamSessionOrderList } from "#src/fund/ui/team-session-order-list.tsx";
import { TeamSessionStatusBadge } from "#src/fund/ui/team-session-status-badge.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import {
  loadOrdersStamp,
  loadReplayAgents,
} from "#src/fund/views/load-live-message-log.ts";
import {
  hasWrites,
  loadSessionWrites,
} from "#src/fund/views/load-session-writes.ts";
import { loadTeamSession } from "#src/fund/views/load-team-session.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

const styles = stylex.create({
  top: {
    paddingBlockStart: `calc(${space._4} + ${safeArea.blockStart} + ${controlHeight.md} + ${space._0})`,
  },
  rest: { paddingBlockStart: rhythm.group },
});

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Session", zh: "工作记录" }) };
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; teamSessionId: string }>;
}) {
  const { locale: rawLocale, teamSessionId } = await params;
  const locale = validateLocale(rawLocale);
  await requirePageSession(locale, `/journal/${teamSessionId}`);
  const id = z.uuid().safeParse(teamSessionId);
  if (!id.success) notFound();
  const db = getFundDb();
  // Read before the session. When the team resumes between the two reads,
  // the stamp that the interrupted session's page watches still changes.
  const deskStamp = await loadDeskStamp(db);
  const [view, agentNames, ideal] = await Promise.all([
    loadTeamSession(db, id.data, {
      provider: marketProviderFor(devLocalDbDir()),
    }),
    loadAgentNames(db),
    loadIdealPortfolio(db, id.data),
  ]);
  if (view === null) notFound();
  const { teamSession } = view;
  const date = displayDate(sessionDate(teamSession), locale, "dayYear");
  const isLive = teamSession.status === "open";
  const blobs = fundBlobStore();
  const [sessionAgents, events, orders, liveEvents, viewTitles, writes] =
    await Promise.all([
      loadReplayAgents(db),
      isLive ? [] : loadReplayEvents(blobs, id.data),
      isLive ? loadOrdersStamp(db, id.data) : "",
      isLive ? loadLiveEvents(blobs, id.data) : null,
      loadViewTitles(
        db,
        ideal?.viewWeights?.byView.map((entry) => entry.view) ?? [],
      ),
      loadSessionWrites(db, id.data),
    ]);
  const interruptedStamp =
    teamSession.status === "interrupted" ? deskStamp : null;
  const cancelledOrders =
    view.cancelled.length === 0 ? null : (
      <Section
        level={3}
        title={t({
          en: "Earlier orders cancelled in this session",
          zh: "这次工作撤掉的旧订单",
        })}
      >
        <TeamSessionOrderList orders={view.cancelled} agentNames={agentNames} />
      </Section>
    );
  const ordersTitle = t({ en: "Orders", zh: "订单" });
  const ordersDescription = t({
    en: "The orders the portfolio manager placed, and what came of them.",
    zh: "基金经理下的订单，以及它们的结果。",
  });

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
    view,
    ideal,
    viewTitles,
    viewKeys: ideal?.viewWeights?.byView.map((entry) => keyWords(entry.view)),
    orders,
    events,
    liveEvents,
    writes,
    writtenViewKeys: writes.views.map((entry) => keyWords(entry.name)),
  });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={date}
        back={{
          href: getLocalePath("/journal", locale),
          label: t({ en: "Journal", zh: "日志" }),
        }}
        css={pageColumn.list}
        flush
        hidesTabBar
      >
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
          />
        )}
        <div css={[pageColumn.base, stack.group, styles.rest]}>
          {interruptedStamp === null ? null : (
            <DeskWatcher stamp={interruptedStamp} />
          )}
          {teamSession.status === "interrupted" ? (
            <Callout
              intent="warning"
              title={t({
                en: "The session was interrupted",
                zh: "这次工作中断了",
              })}
            >
              <div css={stack.item}>
                {view.interruptNote === null ? null : (
                  <MarkdownText>{view.interruptNote}</MarkdownText>
                )}
                <Text as="p" look="bodySmall" measure="none">
                  {teamSession.archived
                    ? t({
                        en: "This was the former team's session. The next start, by hand or scheduled, ends it and begins a new one.",
                        zh: "这是前一个团队的工作。下一次开工，不论手动还是定时，都会结束它，开始新的一次。",
                      })
                    : t({
                        en: "The orders placed before the interruption stay open. Starting the team by hand resumes this session; the scheduled start begins a new one.",
                        zh: "中断前下的订单仍然有效。手动开工会接着这次继续，定时开工则开始新的一次。",
                      })}
                </Text>
              </div>
            </Callout>
          ) : view.closing === null ? null : view.closing.kind ===
            "couldNotWork" ? (
            <Callout intent="neutral">
              <CouldNotWorkText />
            </Callout>
          ) : (
            <Disclosure
              look="card"
              summary={<ClosingTitle kind={view.closing.kind} />}
            >
              <TeamMarkdown>{view.closing.text}</TeamMarkdown>
            </Disclosure>
          )}
          {!hasWrites(writes) ? null : (
            <Section
              level={2}
              look="heading"
              title={t({
                en: "Written in this session",
                zh: "这次写的",
              })}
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
                weightsWithheldUntilWritten: ideal.weightsWithheldUntilWritten,
              }}
              viewTitles={viewTitles}
            />
          )}
          {isLive && view.orders.length === 0 ? null : (
            <Section
              level={2}
              look="heading"
              title={ordersTitle}
              description={ordersDescription}
            >
              {view.orders.length === 0 ? (
                <EmptyState
                  icon={<ReceiptIcon weight="bold" />}
                  title={t({ en: "No orders", zh: "没有订单" })}
                  description={t({
                    en: "No order was placed in this session.",
                    zh: "这次工作没有下单。",
                  })}
                />
              ) : (
                <TeamSessionOrderList
                  orders={view.orders}
                  agentNames={agentNames}
                />
              )}
            </Section>
          )}
          {cancelledOrders}
        </div>
      </NavigationStack>
    </TeamTextSeed>
  );
}
