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
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { MeetingOrderList } from "#src/fund/ui/meeting-order-list.tsx";
import { MeetingStatusBadge } from "#src/fund/ui/meeting-status-badge.tsx";
import { displayTime, sessionDate } from "#src/fund/ui/session-label.ts";
import { SessionView } from "#src/fund/ui/session-view.tsx";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import { loadLiveActivity } from "#src/fund/views/load-live-activity.ts";
import {
  loadOrdersStamp,
  loadReplaySeats,
} from "#src/fund/views/load-live-record.ts";
import { loadMeeting } from "#src/fund/views/load-meeting.ts";
import { loadReplayEvents } from "#src/fund/views/load-replay-events.ts";
import { loadSeatNames } from "#src/fund/views/load-seat-names.ts";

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
  params: Promise<{ locale: string; meetingId: string }>;
}) {
  const { locale: rawLocale, meetingId } = await params;
  const locale = validateLocale(rawLocale);
  await requirePageSession(locale, `/journal/${meetingId}`);
  const id = z.uuid().safeParse(meetingId);
  if (!id.success) notFound();
  const db = getFundDb();
  // Read before the session, so that a carry-on between the two reads still
  // changes the stamp that the cut-off page watches.
  const deskStamp = await loadDeskStamp(db);
  const [view, seatNames] = await Promise.all([
    loadMeeting(db, id.data, {
      provider: marketProviderFor(devLocalDbDir()),
    }),
    loadSeatNames(db),
  ]);
  if (view === null) notFound();
  const { meeting } = view;
  const date = displayDate(sessionDate(meeting), locale, "dayYear");
  const isLive = meeting.status === "open";
  const [sessionSeats, events, orders, activity] = await Promise.all([
    loadReplaySeats(db),
    isLive ? [] : loadReplayEvents(db, id.data),
    isLive ? loadOrdersStamp(db, id.data) : "",
    isLive ? loadLiveActivity(db, id.data) : null,
  ]);
  const cutOffStamp = meeting.status === "interrupted" ? deskStamp : null;
  const cancelledOrders =
    view.cancelled.length === 0 ? null : (
      <Section
        level={3}
        title={t({
          en: "Earlier orders it cancelled",
          zh: "这次工作撤掉的旧订单",
        })}
      >
        <MeetingOrderList orders={view.cancelled} seatNames={seatNames} />
      </Section>
    );
  const ordersTitle = t({ en: "Orders", zh: "订单" });
  const ordersDescription = t({
    en: "What the portfolio manager proposed, and what came of it.",
    zh: "基金经理提议的订单，以及它们的结果。",
  });

  const heading = (
    <>
      <Heading level={1} look="h4">
        {date}
      </Heading>
      <MetaLine
        facts={[
          <MeetingStatusBadge key="status" status={meeting.status} />,
          t({ en: "{when} ET", zh: "美东 {when}" }).replace(
            "{when}",
            displayTime(meeting.openedAt, locale),
          ),
        ]}
      />
    </>
  );

  return (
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
      {!isLive && view.record.length === 0 ? (
        <div css={[pageColumn.base, stack.item, styles.top]}>
          <div>{heading}</div>
          <EmptyState
            icon={<ChatsIcon weight="bold" />}
            title={t({ en: "Nothing said yet", zh: "还没有发言" })}
          />
        </div>
      ) : (
        <SessionView
          header={heading}
          meetingId={meeting.id}
          record={view.record}
          seats={sessionSeats}
          live={isLive ? { orders, activity } : null}
          events={events}
        />
      )}
      <div css={[pageColumn.base, stack.group, styles.rest]}>
        {cutOffStamp === null ? null : <DeskWatcher stamp={cutOffStamp} />}
        {meeting.status === "interrupted" ? (
          <Callout
            intent="warning"
            title={t({ en: "The session was cut off", zh: "这次工作中断了" })}
          >
            <div css={stack.item}>
              {view.interruptNote === null ? null : (
                <MarkdownText>{view.interruptNote}</MarkdownText>
              )}
              <Text as="p" look="bodySmall" measure="none">
                {t({
                  en: "The orders the risk officer approved are live; the proposals with no sign-off wait for the risk officer. A start by hand carries this session on, and the daily start begins a new one.",
                  zh: "风控已批准的订单已经生效；没有签字的提议继续等风控签字。手动开工会接着这次继续，每天的定时开工则开始新的一次。",
                })}
              </Text>
            </div>
          </Callout>
        ) : meeting.status === "open" ? null : meeting.minutes === null ? (
          <Callout intent="neutral">
            {view.pmCouldNotWork
              ? t({
                  en: "The portfolio manager could not work in this session, so there are no minutes.",
                  zh: "基金经理这次没能工作，所以没有会议纪要。",
                })
              : t({
                  en: "The portfolio manager wrote no minutes for this session.",
                  zh: "这次工作基金经理没有写会议纪要。",
                })}
          </Callout>
        ) : (
          <Disclosure
            look="card"
            summary={t({ en: "Minutes", zh: "会议纪要" })}
          >
            <MarkdownText>{meeting.minutes}</MarkdownText>
          </Disclosure>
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
                  en: "No order was proposed in this session.",
                  zh: "这次工作没有提议订单。",
                })}
              />
            ) : (
              <MeetingOrderList orders={view.orders} seatNames={seatNames} />
            )}
          </Section>
        )}
        {cancelledOrders}
      </div>
    </NavigationStack>
  );
}
