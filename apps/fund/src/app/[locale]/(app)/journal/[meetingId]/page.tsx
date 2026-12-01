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
import { displayDate } from "#src/fund/ui/display-date.ts";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { MeetingOrderList } from "#src/fund/ui/meeting-order-list.tsx";
import { MeetingStatusBadge } from "#src/fund/ui/meeting-status-badge.tsx";
import { RecordList } from "#src/fund/ui/record-list.tsx";
import { loadMeeting } from "#src/fund/views/load-meeting.ts";
import { loadSeatNames } from "#src/fund/views/load-seat-names.ts";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Meeting", zh: "会议" }) };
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
  const [view, seatNames] = await Promise.all([
    loadMeeting(db, id.data),
    loadSeatNames(db),
  ]);
  if (view === null) notFound();
  const { meeting } = view;
  const date = displayDate(meeting.date, locale, "long");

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
        title={t({ en: "Meeting for {date}", zh: "{date}的会议" }).replace(
          "{date}",
          date,
        )}
      />
      {meeting.status === "interrupted" ? (
        <Callout
          intent="warning"
          title={t({ en: "The meeting was cut off", zh: "会议中断了" })}
        >
          <div css={stack.item}>
            {view.interruptNote === null ? null : (
              <MarkdownText>{view.interruptNote}</MarkdownText>
            )}
            <Text as="p" look="bodySmall" measure="none">
              {t({
                en: "The orders the risk officer approved are live; the proposals with no sign-off wait for the meeting to carry on, later the same day.",
                zh: "风控已批准的订单已经生效；没有签字的提议要等同一天晚些时候会议接着开。",
              })}
            </Text>
          </div>
        </Callout>
      ) : meeting.status === "abandoned" ? (
        <Callout intent="neutral">
          {t({
            en: "The meeting did not finish before the next one opened. The orders the risk officer had approved stayed live; the proposals with no sign-off were dropped.",
            zh: "这次会议在下一次会议开始前没有开完。风控已批准的订单仍然有效；没有签字的提议已放弃。",
          })}
        </Callout>
      ) : meeting.status === "open" ? (
        <Callout intent="info">
          {t({
            en: "The meeting is in progress. An order goes live as soon as the risk officer approves it.",
            zh: "会议正在进行。订单一经风控批准就生效。",
          })}
        </Callout>
      ) : meeting.minutes === null ? (
        <Callout intent="neutral">
          {view.pmCouldNotWork
            ? t({
                en: "The portfolio manager could not work that day, so there are no minutes.",
                zh: "基金经理当天没能工作，所以没有会议纪要。",
              })
            : t({
                en: "The portfolio manager wrote no minutes on this day.",
                zh: "这一天基金经理没有写会议纪要。",
              })}
        </Callout>
      ) : (
        <Section
          level={2}
          look="heading"
          title={t({ en: "Minutes", zh: "会议纪要" })}
          description={t({
            en: "What the portfolio manager wrote when the meeting closed.",
            zh: "会议结束时基金经理写下的纪要。",
          })}
        >
          <Card>
            <MarkdownText>{meeting.minutes}</MarkdownText>
          </Card>
        </Section>
      )}
      <Section
        level={2}
        look="heading"
        title={t({ en: "Orders", zh: "订单" })}
        description={t({
          en: "What the portfolio manager proposed, and what came of it.",
          zh: "基金经理提议的订单，以及它们的结果。",
        })}
      >
        {view.orders.length === 0 ? (
          <EmptyState
            icon={<ReceiptIcon weight="bold" />}
            title={t({ en: "No orders", zh: "没有订单" })}
            description={t({
              en: "The meeting proposed no order.",
              zh: "这次会议没有提议订单。",
            })}
          />
        ) : (
          <MeetingOrderList orders={view.orders} seatNames={seatNames} />
        )}
      </Section>
      {view.cancelled.length === 0 ? null : (
        <Section
          level={3}
          title={t({
            en: "Earlier orders it cancelled",
            zh: "这次会议撤掉的旧订单",
          })}
        >
          <MeetingOrderList orders={view.cancelled} seatNames={seatNames} />
        </Section>
      )}
      <Section
        level={2}
        look="heading"
        title={t({ en: "Record", zh: "发言记录" })}
        description={t({
          en: "Every message, work note and raised hand of the day, and everything said at the meeting, in order. Nothing is ever removed.",
          zh: "当天的每条消息、工作小结和举手，以及会上说的每一句话，按顺序记录，从不删改。",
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
    </NavigationStack>
  );
}
