import { CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr/CalendarBlank";
import { ReceiptIcon } from "@phosphor-icons/react/dist/ssr/Receipt";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { Card } from "@tuja/ui/components/card";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { show } from "@tuja/ui/primitives/show.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { GUARDRAILS } from "#src/fund/guardrails.ts";
import { isSession } from "#src/fund/market/is-session.ts";
import { CancelledOrderCard } from "#src/fund/ui/cancelled-order-card.tsx";
import { CorrectionList } from "#src/fund/ui/correction-list.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { DividendCard } from "#src/fund/ui/dividend-card.tsx";
import { FundHeadline } from "#src/fund/ui/fund-headline.tsx";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { MeetingOrderList } from "#src/fund/ui/meeting-order-list.tsx";
import { OrderTicket } from "#src/fund/ui/order-ticket.tsx";
import { sessionLabel } from "#src/fund/ui/session-label.ts";
import { SignOutButton } from "#src/fund/ui/sign-out-button.tsx";
import { SplitCard } from "#src/fund/ui/split-card.tsx";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import { loadDesk, type DeskView } from "#src/fund/views/load-desk.ts";
import type { SeatNames } from "#src/fund/views/load-seat-names.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Desk", zh: "交易台" }) };
}

function LatestMeeting({
  meeting,
  locale,
}: {
  meeting: NonNullable<DeskView["latestMeeting"]>;
  locale: SupportedLocale;
}) {
  const when = sessionLabel(meeting, locale);
  const meetingLink = (
    <Button
      href={getLocalePath(`/journal/${meeting.id}`, locale)}
      look="outline"
      size="sm"
    >
      {meeting.status === "open"
        ? t({ en: "Watch the team work", zh: "看团队工作" })
        : meeting.status === "closed" && meeting.minutes !== null
          ? t({ en: "Read the minutes", zh: "看会议纪要" })
          : t({ en: "Read the record", zh: "看发言记录" })}
    </Button>
  );
  switch (meeting.status) {
    case "open":
      return (
        <Callout
          intent="info"
          title={t({
            en: "The team is at work, since {when}",
            zh: "团队正在工作，从 {when} 开始",
          }).replace("{when}", when)}
          action={meetingLink}
        >
          <div css={stack.item}>
            <Text as="p" look="bodySmall" measure="none">
              {meeting.waiting === 0 && meeting.approved === 0
                ? t({
                    en: "No order is proposed yet.",
                    zh: "还没有提议订单。",
                  })
                : t({
                    en: "Approved and live: {approved}. Waiting for the risk officer: {waiting}.",
                    zh: "已批准并生效：{approved} 笔；等待风控签字：{waiting} 笔。",
                  })
                    .replace("{approved}", String(meeting.approved))
                    .replace("{waiting}", String(meeting.waiting))}
            </Text>
            <Text as="p" look="bodySmall" measure="none">
              {t({
                en: "An order goes live as soon as the risk officer approves it, and then shows under Open orders. The portfolio manager can still cancel it later.",
                zh: "订单一经风控批准就生效，并列在“开着的订单”里。之后基金经理仍可以撤单。",
              })}
            </Text>
          </div>
        </Callout>
      );
    case "interrupted":
      return (
        <Callout
          intent="warning"
          title={t({
            en: "The session that began {when} was cut off",
            zh: "{when} 开始的工作中断了",
          }).replace("{when}", when)}
          action={meetingLink}
        >
          <div css={stack.item}>
            {meeting.interruptNote === null ? null : (
              <MarkdownText>{meeting.interruptNote}</MarkdownText>
            )}
            <Text as="p" look="bodySmall" measure="none">
              {t({
                en: "The orders the risk officer approved before the cut are live, and are listed under Open orders. A start by hand carries this session on, and the daily start begins a new one; the portfolio manager can still cancel an approved order later.",
                zh: "中断前风控已批准的订单已经生效，列在“开着的订单”里。手动开工会接着这次继续，每天的定时开工则开始新的一次；之后基金经理仍可以撤掉已批准的订单。",
              })}
            </Text>
          </div>
        </Callout>
      );
    case "closed":
      return (
        <Card>
          <div css={stack.item}>
            <Text as="p" look="caption" tone="muted">
              {t({
                en: "What the team decided in the session that began {when}",
                zh: "团队在 {when} 开始的工作里做的决定",
              }).replace("{when}", when)}
            </Text>
            {meeting.minutes === null ? (
              <Text as="p" look="bodySmall" tone="muted">
                {meeting.unsolved.some((seat) => seat.role === "pm")
                  ? t({
                      en: "The portfolio manager could not work in this session, so there are no minutes.",
                      zh: "基金经理这次没能工作，所以没有会议纪要。",
                    })
                  : t({
                      en: "The portfolio manager wrote no minutes for this session.",
                      zh: "这次工作基金经理没有写会议纪要。",
                    })}
              </Text>
            ) : (
              <MarkdownText>{meeting.minutes}</MarkdownText>
            )}
            <div>{meetingLink}</div>
          </div>
        </Card>
      );
  }
}

function StartFailureCallout({
  failure,
  locale,
}: {
  failure: NonNullable<DeskView["startFailure"]>;
  locale: SupportedLocale;
}) {
  return (
    <Callout
      intent="warning"
      title={t({
        en: "The team started at {when} and did not get to work",
        zh: "团队在 {when} 启动了，但没有开成工",
      }).replace(
        "{when}",
        sessionLabel({ openedAt: failure.reportedAt }, locale),
      )}
    >
      <div css={stack.item}>
        <Text as="p" look="bodySmall" measure="none" verbatim>
          {t({ en: "Reason: {reason}", zh: "原因：{reason}" }).replace(
            "{reason}",
            () => failure.reason,
          )}
        </Text>
        <Text as="p" look="bodySmall" measure="none">
          {t({
            en: "This notice stays until a session begins or carries on.",
            zh: "等到有一次工作开始或接着进行，这条提示才会消失。",
          })}
        </Text>
      </div>
    </Callout>
  );
}

function UnsolvedSeats({
  meeting,
  seatNames,
  locale,
}: {
  meeting: NonNullable<DeskView["latestMeeting"]>;
  seatNames: SeatNames;
  locale: SupportedLocale;
}) {
  if (meeting.unsolved.length === 0) return null;
  const downLine = t({
    en: "{name} could not work in it: {reason}",
    zh: "{name} 这次没能工作：{reason}",
  });
  return (
    <Callout
      intent="warning"
      title={t({
        en: "Not all of the team could work in the session that began {when}",
        zh: "{when} 开始的工作里有团队成员没能工作",
      }).replace("{when}", sessionLabel(meeting, locale))}
    >
      <div css={stack.item}>
        {meeting.unsolved.map(({ seatId, reason }, index) => (
          <Text
            key={`${seatId}:${String(index)}`}
            as="p"
            look="bodySmall"
            measure="none"
          >
            {downLine
              .replace("{name}", () => seatNames[seatId] ?? seatId)
              .replace("{reason}", () => reason)}
          </Text>
        ))}
      </div>
    </Callout>
  );
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/");
  const db = getFundDb();
  const [desk, stamp] = await Promise.all([loadDesk(db), loadDeskStamp(db)]);
  const { state, latestMeeting, seatNames } = desk;

  return (
    <NavigationStack
      label={t({ en: "Desk", zh: "交易台" })}
      css={pageColumn.report}
    >
      <PageHeader
        size="sm"
        eyebrow={displayDate(state.today, locale, "long")}
        title={t({ en: "Desk", zh: "交易台" })}
      />
      <DeskWatcher stamp={stamp} />
      <FundHeadline state={state} locale={locale} />
      <div css={stack.group}>
        {desk.startFailure === null ? null : (
          <StartFailureCallout failure={desk.startFailure} locale={locale} />
        )}
        <Section
          level={2}
          look="heading"
          title={t({ en: "Latest session", zh: "最近一次工作" })}
        >
          {latestMeeting === null ? (
            <EmptyState
              icon={<CalendarBlankIcon weight="bold" />}
              title={t({
                en: "The team has not started yet",
                zh: "团队还没有开过工",
              })}
              description={t({
                en: "The team works on your computer; this site does not start it. Once it works, the Desk shows the team's decisions, the open orders and the minutes.",
                zh: "团队在你的电脑上工作，网站不会让它开工。开工之后，团队的决定、开着的订单和会议纪要都会显示在这里。",
              })}
            />
          ) : (
            <div css={stack.item}>
              {!latestMeeting.workedToday &&
              latestMeeting.status !== "open" &&
              isSession(state.today) ? (
                <Callout
                  intent="neutral"
                  title={t({
                    en: "The team has not started today",
                    zh: "今天团队还没有开工",
                  })}
                >
                  {t({
                    en: "The team starts work on your computer. It does not start while the computer is off or asleep.",
                    zh: "团队在你的电脑上开工。电脑关着或睡着时不会开工。",
                  })}
                </Callout>
              ) : null}
              <UnsolvedSeats
                meeting={latestMeeting}
                seatNames={seatNames}
                locale={locale}
              />
              <LatestMeeting meeting={latestMeeting} locale={locale} />
            </div>
          )}
        </Section>
        {desk.splits.length > 0 ? (
          <Section
            level={2}
            look="heading"
            title={
              desk.splits.every((split) => split.numerator < split.denominator)
                ? t({ en: "Reverse splits to confirm", zh: "合股待确认" })
                : desk.splits.some(
                      (split) => split.numerator < split.denominator,
                    )
                  ? t({
                      en: "Splits and reverse splits to confirm",
                      zh: "拆股、合股待确认",
                    })
                  : t({ en: "Splits to confirm", zh: "拆股待确认" })
            }
            description={t({
              en: "A split or a reverse split enters the book only when you confirm what your broker shows. The team already knows of it.",
              zh: "拆股或合股要等你按券商显示确认后才记入账本。团队已经知道。",
            })}
          >
            <div css={stack.item}>
              {desk.splits.map((split) => (
                <SplitCard
                  key={`${split.symbol}:${split.date}`}
                  split={split}
                />
              ))}
            </div>
          </Section>
        ) : null}
        {desk.dividends.length > 0 ? (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Dividends to record", zh: "待录入的股息" })}
            description={t({
              en: "Dividends enter the book only when you record them, after the {rate} US withholding tax.",
              zh: "股息只有在你录入后才会记入账本，入账的是扣除 {rate} 美国预扣税后的金额。",
            }).replace(
              "{rate}",
              `${String(Math.round(GUARDRAILS.dividendWithholdingTax * 100))}%`,
            )}
          >
            <div css={stack.item}>
              {desk.dividends.map((dividend) => (
                <DividendCard
                  key={`${dividend.symbol}:${dividend.exDate}`}
                  dividend={dividend}
                  today={state.today}
                />
              ))}
            </div>
          </Section>
        ) : null}
        {latestMeeting === null ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Open orders", zh: "开着的订单" })}
            description={t({
              en: "Newest approval first. Each order is live from the risk officer's approval until all of it fills, its last day passes or the portfolio manager cancels it, for the shares and the limit shown. Record each fill when your broker shows it: an order with no fill recorded has not filled, and a part fill leaves the rest open.",
              zh: "最近批准的在前。每笔订单从风控批准起，按所列股数和限价生效，直到全部成交、过了最后一天，或被基金经理撤单。券商显示成交后，在这里录入每一笔成交：没有录入成交的订单就是没有成交，部分成交后其余部分继续开着。",
            })}
          >
            {desk.open.length === 0 ? (
              <EmptyState
                icon={<ReceiptIcon weight="bold" />}
                title={t({ en: "No open orders", zh: "没有开着的订单" })}
                description={t({
                  en: "No approved order has shares with no fill recorded.",
                  zh: "没有哪笔已批准的订单还有未录入成交的股数。",
                })}
              />
            ) : (
              <div css={stack.item}>
                {desk.open.map((ticket) => (
                  <OrderTicket
                    key={ticket.id}
                    ticket={ticket}
                    seatNames={seatNames}
                  />
                ))}
              </div>
            )}
          </Section>
        )}
        {desk.cancelled.length === 0 ? null : (
          <Section
            level={3}
            title={t({
              en: "Cancelled after they went live",
              zh: "生效后被撤的订单",
            })}
            description={t({
              en: "The portfolio manager cancelled these orders after the risk officer approved them. If you placed one at your broker, cancel it there. If some of it filled before the cancel, record the fill as usual.",
              zh: "这些订单经风控批准后，又被基金经理撤单。如果你已经在券商处下了单，请在那里撤单；如果撤单前已经有成交，照常录入成交。",
            })}
          >
            <div css={stack.item}>
              {desk.cancelled.map((order) => (
                <CancelledOrderCard key={order.id} order={order} />
              ))}
            </div>
          </Section>
        )}
        {desk.waiting.length === 0 ? null : (
          <Section
            level={3}
            title={t({
              en: "Waiting for the risk officer",
              zh: "等风控签字的订单",
            })}
            description={t({
              en: "These orders are not live yet, so do not place them. Each waits until the risk officer approves or vetoes it, the portfolio manager withdraws it, or its last day passes. Once approved, it shows under Open orders.",
              zh: "这些订单还没有生效，先不要下单。每笔都会一直等着，直到风控批准或否决、基金经理撤回，或者过了最后一天。批准后会列在“开着的订单”里。",
            })}
          >
            <MeetingOrderList orders={desk.waiting} seatNames={seatNames} />
          </Section>
        )}
        {desk.pastLastDay.length === 0 ? null : (
          <Section
            level={3}
            title={t({
              en: "Past their last day",
              zh: "已过最后一天的订单",
            })}
            description={t({
              en: "These no longer work at your broker. If one filled before its end and you have not recorded it, record the fill. An order stays on the Desk while it has shares with no fill recorded.",
              zh: "这些订单在券商处已经失效。如果到期前有成交还没录入，可以补录。只要还有股数没录入成交，订单就留在这里。",
            })}
          >
            <Disclosure
              summary={t({
                en: "{count} orders, newest last day first",
                zh: "{count} 笔订单，最后一天最近的在前",
              }).replace("{count}", String(desk.pastLastDay.length))}
            >
              <div css={stack.item}>
                {desk.pastLastDay.map((ticket) => (
                  <OrderTicket
                    key={ticket.id}
                    ticket={ticket}
                    seatNames={seatNames}
                  />
                ))}
              </div>
            </Disclosure>
          </Section>
        )}
        {desk.corrections.length === 0 ? null : (
          <Section
            level={2}
            look="heading"
            title={t({
              en: "Corrected prices of holdings",
              zh: "持仓价格的数据更正",
            })}
            description={t({
              en: "The team found these closes wrong at the source and corrected them. The fund's value uses the corrected price. If a basis does not convince you, revoke it.",
              zh: "团队认为数据源的这些收盘价有误，做了更正。基金估值按更正后的价格计算。如果你觉得依据不成立，可以撤销。",
            })}
          >
            <CorrectionList
              items={desk.corrections.map((correction) => ({
                ...correction,
                kind: "bar",
                revokedOn: null,
                revokeNote: null,
                replaced: false,
              }))}
              seatNames={seatNames}
              revocable
            />
          </Section>
        )}
      </div>
      <FlowBlock css={show.narrow}>
        <SignOutButton />
      </FlowBlock>
    </NavigationStack>
  );
}
