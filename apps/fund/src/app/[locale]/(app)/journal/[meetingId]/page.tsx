import { ChatsIcon } from "@phosphor-icons/react/dist/ssr/Chats";
import { ReceiptIcon } from "@phosphor-icons/react/dist/ssr/Receipt";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Callout } from "@tuja/ui/components/callout";
import { Card } from "@tuja/ui/components/card";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { LiveSession } from "#src/fund/ui/live-session.tsx";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { MeetingOrderList } from "#src/fund/ui/meeting-order-list.tsx";
import { MeetingStatusBadge } from "#src/fund/ui/meeting-status-badge.tsx";
import { RecordList } from "#src/fund/ui/record-list.tsx";
import { displayTime, sessionDate } from "#src/fund/ui/session-label.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import { loadLiveActivity } from "#src/fund/views/load-live-activity.ts";
import {
  loadOrdersStamp,
  loadRoomSeats,
} from "#src/fund/views/load-live-record.ts";
import { loadMeeting } from "#src/fund/views/load-meeting.ts";
import { loadSeatNames } from "#src/fund/views/load-seat-names.ts";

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
    loadMeeting(db, id.data),
    loadSeatNames(db),
  ]);
  if (view === null) notFound();
  const { meeting } = view;
  const date = displayDate(sessionDate(meeting), locale, "long");
  const began = displayTime(meeting.openedAt, locale);
  const live =
    meeting.status === "open"
      ? await Promise.all([
          loadRoomSeats(db),
          loadOrdersStamp(db, id.data),
          loadLiveActivity(db, id.data),
        ])
      : null;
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

  return (
    <NavigationStack
      label={date}
      back={{
        href: getLocalePath("/journal", locale),
        label: t({ en: "Journal", zh: "日志" }),
      }}
      css={pageColumn.list}
    >
      <PageHeader
        size="sm"
        eyebrow={<MeetingStatusBadge status={meeting.status} />}
        title={date}
        description={t({
          en: "Began {when}, New York time",
          zh: "美东时间 {when} 开始",
        }).replace("{when}", began)}
      />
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
        <Section
          level={2}
          look="heading"
          title={t({ en: "Minutes", zh: "会议纪要" })}
          description={t({
            en: "What the portfolio manager wrote at the end of the session.",
            zh: "这次工作结束时基金经理写下的纪要。",
          })}
        >
          <Card>
            <MarkdownText>{meeting.minutes}</MarkdownText>
          </Card>
        </Section>
      )}
      {live === null ? (
        <>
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
          {cancelledOrders}
          <Section
            level={2}
            look="heading"
            title={t({ en: "Record", zh: "发言记录" })}
            description={t({
              en: "Every message, work note and raised hand of the session, and everything said at its meetings, in order. Nothing is ever removed.",
              zh: "这次工作的每条消息、工作小结和举手，以及会上说的每一句话，按顺序记录，从不删改。",
            })}
          >
            {view.record.length === 0 ? (
              <EmptyState
                icon={<ChatsIcon weight="bold" />}
                title={t({ en: "Nothing said yet", zh: "还没有发言" })}
              />
            ) : (
              <RecordList entries={view.record} seatNames={seatNames} />
            )}
          </Section>
        </>
      ) : (
        <LiveSession
          meetingId={meeting.id}
          record={view.record}
          seats={live[0]}
          orders={live[1]}
          activity={live[2]}
          seatNames={seatNames}
        >
          {view.orders.length === 0 ? null : (
            <Section
              level={2}
              look="heading"
              title={ordersTitle}
              description={ordersDescription}
            >
              <MeetingOrderList orders={view.orders} seatNames={seatNames} />
            </Section>
          )}
          {cancelledOrders}
        </LiveSession>
      )}
    </NavigationStack>
  );
}
