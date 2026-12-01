import { CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr/CalendarBlank";
import { ReceiptIcon } from "@phosphor-icons/react/dist/ssr/Receipt";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { Card } from "@tuja/ui/components/card";
import { EmptyState } from "@tuja/ui/components/empty-state";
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
import { displayDate } from "#src/fund/ui/display-date.ts";
import { DividendCard } from "#src/fund/ui/dividend-card.tsx";
import { FundHeadline } from "#src/fund/ui/fund-headline.tsx";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { MeetingOrderList } from "#src/fund/ui/meeting-order-list.tsx";
import { OrderTicket } from "#src/fund/ui/order-ticket.tsx";
import { PendingOrderCard } from "#src/fund/ui/pending-order-card.tsx";
import { SignOutButton } from "#src/fund/ui/sign-out-button.tsx";
import { SplitCard } from "#src/fund/ui/split-card.tsx";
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
  const date = displayDate(meeting.date, locale, "weekday");
  const meetingLink = (
    <Button
      href={getLocalePath(`/journal/${meeting.id}`, locale)}
      look="outline"
      size="sm"
    >
      {meeting.status === "closed" && meeting.minutes !== null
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
            en: "The meeting for {date} is in progress",
            zh: "{date}的会议正在进行",
          }).replace("{date}", date)}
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
                en: "An order goes live as soon as the risk officer approves it, and then shows under Orders to place. The portfolio manager can still cancel it later.",
                zh: "订单一经风控批准就生效，并列在“要下的订单”里。之后基金经理仍可以撤单。",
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
            en: "The meeting for {date} was cut off",
            zh: "{date}的会议中断了",
          }).replace("{date}", date)}
          action={meetingLink}
        >
          <div css={stack.item}>
            {meeting.interruptNote === null ? null : (
              <MarkdownText>{meeting.interruptNote}</MarkdownText>
            )}
            <Text as="p" look="bodySmall" measure="none">
              {t({
                en: "The orders the risk officer approved before the cut are live, and are listed under Orders to place. The meeting can carry on later the same day, and the portfolio manager can still cancel an approved order later.",
                zh: "中断前风控已批准的订单已经生效，列在“要下的订单”里。同一天之内可以接着开；之后基金经理仍可以撤掉已批准的订单。",
              })}
            </Text>
          </div>
        </Callout>
      );
    case "abandoned":
      return (
        <Callout
          intent="neutral"
          title={t({
            en: "The meeting for {date} did not finish",
            zh: "{date}的会议没有开完",
          }).replace("{date}", date)}
          action={meetingLink}
        >
          {meeting.approved === 0
            ? t({
                en: "It placed no order.",
                zh: "这次会议没有下单。",
              })
            : t({
                en: "The orders the risk officer had approved stayed live; the proposals with no sign-off still wait for the risk officer.",
                zh: "风控已批准的订单仍然有效；没有签字的提议继续等风控签字。",
              })}
        </Callout>
      );
    case "closed":
      return (
        <Card>
          <div css={stack.item}>
            <Text as="p" look="caption" tone="muted">
              {t({
                en: "What the team decided for {date}",
                zh: "团队为{date}做的决定",
              }).replace("{date}", date)}
            </Text>
            {meeting.minutes === null ? (
              <Text as="p" look="bodySmall" tone="muted">
                {meeting.unsolved.some((seat) => seat.role === "pm")
                  ? t({
                      en: "The portfolio manager could not work that day, so there are no minutes.",
                      zh: "基金经理当天没能工作，所以没有会议纪要。",
                    })
                  : t({
                      en: "The portfolio manager wrote no minutes on this day.",
                      zh: "这一天基金经理没有写会议纪要。",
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

function UniverseProblemCallout({
  problem,
  locale,
}: {
  problem: NonNullable<DeskView["universeProblem"]>;
  locale: SupportedLocale;
}) {
  return (
    <Callout
      intent="warning"
      title={t({
        en: "The S&P 500 list could not be updated",
        zh: "标普 500 成分股名单没能更新",
      })}
    >
      <div css={stack.item}>
        <Text as="p" look="bodySmall" measure="none">
          {problem.asOfInForce === null
            ? t({
                en: "The fund still uses its starting list.",
                zh: "基金仍在使用初始名单。",
              })
            : t({
                en: "The fund still uses the list as of {date}.",
                zh: "基金仍在使用截至{date}的名单。",
              }).replace(
                "{date}",
                displayDate(problem.asOfInForce, locale, "dayYear"),
              )}
        </Text>
        <Text as="p" look="bodySmall" measure="none">
          {t({ en: "Reason: {reason}", zh: "原因：{reason}" }).replace(
            "{reason}",
            () => problem.reason,
          )}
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
  const date = displayDate(meeting.date, locale, "weekday");
  const downLine = t({
    en: "{name} could not work that day: {reason}",
    zh: "{name} 当天没能工作：{reason}",
  });
  return (
    <Callout
      intent="warning"
      title={t({
        en: "Not all of the team could work on {date}",
        zh: "{date}有团队成员没能工作",
      }).replace("{date}", date)}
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
  const desk = await loadDesk(getFundDb());
  const { state, latestMeeting, placingMeeting, seatNames } = desk;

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
      <FundHeadline state={state} locale={locale} />
      <div css={stack.group}>
        {desk.universeProblem === null ? null : (
          <UniverseProblemCallout
            problem={desk.universeProblem}
            locale={locale}
          />
        )}
        <Section
          level={2}
          look="heading"
          title={t({ en: "Latest meeting", zh: "最近的会议" })}
        >
          {latestMeeting === null ? (
            <EmptyState
              icon={<CalendarBlankIcon weight="bold" />}
              title={t({
                en: "The team has not met yet",
                zh: "团队还没有开过会",
              })}
              description={t({
                en: "The meeting runs on your computer; this site does not start it. The first meeting puts the {amount} in, converted to USD that day. Then the Desk shows the team's decisions, the orders to place and the minutes.",
                zh: "会议在你的电脑上进行，网站不会启动会议。第一次会议会存入 {amount}，按当天汇率换成美元。之后团队的决定、要下的订单和会议纪要都会显示在这里。",
              }).replace(
                "{amount}",
                `£${GUARDRAILS.startingCapitalGbp.toLocaleString("en-GB")}`,
              )}
            />
          ) : (
            <div css={stack.item}>
              {latestMeeting.date < state.today && isSession(state.today) ? (
                <Callout
                  intent="neutral"
                  title={t({
                    en: "The team has not started today",
                    zh: "今天团队还没有开工",
                  })}
                >
                  {t({
                    en: "The team's day starts on your computer. It does not start while the computer is off or asleep.",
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
        {desk.pending.length > 0 ? (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Did these fill?", zh: "这些订单成交了吗？" })}
            description={t({
              en: "Record what happened at your broker. If you do not answer before the next meeting, the order counts as not filled on those days, and the portfolio manager decides whether to keep it or cancel it.",
              zh: "请按券商的结果录入。如果下次会议前没有回答，这些交易日按未成交处理，由基金经理决定继续挂单还是撤单。",
            })}
          >
            <div css={stack.item}>
              {desk.pending.map((order) => (
                <PendingOrderCard key={order.id} order={order} />
              ))}
            </div>
          </Section>
        ) : null}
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
        {placingMeeting === null ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Orders to place", zh: "要下的订单" })}
            description={(placingMeeting.status === "closed"
              ? t({
                  en: "From the meeting for {date}. Place each as a limit order with your broker, for exactly the shares and the limit shown.",
                  zh: "来自{date}的会议。请在券商处按所列股数和限价，把每笔下成限价单。",
                })
              : t({
                  en: "From the meeting for {date}, which has not ended. Each order is live from the risk officer's approval: place it as a limit order with your broker, for exactly the shares and the limit shown. The portfolio manager can still cancel one later, and more can come.",
                  zh: "来自{date}的会议，会议还没有结束。每笔订单在风控批准时生效：请在券商处按所列股数和限价下成限价单。之后基金经理仍可以撤单，也可能还有新的订单。",
                })
            ).replace(
              "{date}",
              displayDate(placingMeeting.date, locale, "weekday"),
            )}
          >
            {desk.tickets.length === 0 ? (
              placingMeeting.status === "closed" ? (
                <EmptyState
                  icon={<ReceiptIcon weight="bold" />}
                  title={t({ en: "Nothing to place", zh: "没有要下的订单" })}
                  description={t({
                    en: "No order of that meeting still waits for you.",
                    zh: "那次会议没有还需要你去下的订单。",
                  })}
                />
              ) : (
                <EmptyState
                  icon={<ReceiptIcon weight="bold" />}
                  title={t({
                    en: "Nothing to place yet",
                    zh: "还没有要下的订单",
                  })}
                  description={t({
                    en: "No order of this meeting is approved and waiting for you yet.",
                    zh: "这次会议还没有已批准、需要你去下的订单。",
                  })}
                />
              )
            ) : (
              <div css={stack.item}>
                {desk.tickets.map((ticket) => (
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
              en: "The portfolio manager cancelled these orders after the risk officer approved them. If you placed one at your broker, cancel it there. If it already filled, record the fill as usual.",
              zh: "这些订单经风控批准后，又被基金经理撤单。如果你已经在券商处下了单，请在那里撤单；如果已经成交，照常录入成交。",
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
              en: "These orders are not live yet, so do not place them. Each waits until the risk officer approves or vetoes it, the portfolio manager withdraws it, or its last day passes. Once approved, it shows under Orders to place.",
              zh: "这些订单还没有生效，先不要下单。每笔都会一直等着，直到风控批准或否决、基金经理撤回，或者过了最后一天。批准后会列在“要下的订单”里。",
            })}
          >
            <MeetingOrderList orders={desk.waiting} seatNames={seatNames} />
          </Section>
        )}
        {desk.stillWorking.length === 0 ? null : (
          <Section
            level={3}
            title={t({
              en: "Still working from earlier meetings",
              zh: "早前会议仍在挂着的订单",
            })}
            description={t({
              en: "Leave these in place at your broker until they fill or lapse. When one fills, record it on its card.",
              zh: "请在券商处保留这些订单，直到成交或到期。成交了就在它的卡片上录入。",
            })}
          >
            <div css={stack.item}>
              {desk.stillWorking.map((ticket) => (
                <OrderTicket
                  key={ticket.id}
                  ticket={ticket}
                  seatNames={seatNames}
                />
              ))}
            </div>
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
      <div css={show.narrow}>
        <SignOutButton />
      </div>
    </NavigationStack>
  );
}
