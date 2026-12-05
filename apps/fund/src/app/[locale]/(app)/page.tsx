import { CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr/CalendarBlank";
import { t } from "@tuja/i18n";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Callout } from "@tuja/ui/components/callout";
import { Columns } from "@tuja/ui/components/columns";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { show } from "@tuja/ui/primitives/show.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { navClose } from "#src/fund/ledger/nav-close.ts";
import { isSession } from "#src/fund/market/is-session.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { CorrectionList } from "#src/fund/ui/correction-list.tsx";
import { DeskTodo } from "#src/fund/ui/desk-todo.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { FundHero, type HeroFund } from "#src/fund/ui/fund-hero.tsx";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { sessionLabel } from "#src/fund/ui/session-label.ts";
import { SignOutButton } from "#src/fund/ui/sign-out-button.tsx";
import { TeamCard } from "#src/fund/ui/team-card.tsx";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import {
  loadDesk,
  type DeskView,
  type LatestMeeting,
} from "#src/fund/views/load-desk.ts";
import type { FundState } from "#src/fund/views/load-fund-state.ts";
import type { SeatNames } from "#src/fund/views/load-seat-names.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Desk", zh: "交易台" }) };
}

function heroFund(state: FundState): HeroFund | null {
  const { portfolio, deposit } = state;
  if (deposit === null) return null;
  return {
    nav: portfolio.nav,
    cashWeightPct: portfolio.cashWeightPct,
    returnPct: state.returnPct,
    benchmarkReturnPct: state.benchmarkReturnPct,
    benchmarkComparable: state.benchmarkComparable,
    close: navClose(portfolio.positions),
    startedOn: deposit.date,
    cash: portfolio.cash,
    points: state.history,
  };
}

function CutOffCallout({
  meeting,
  locale,
}: {
  meeting: LatestMeeting;
  locale: SupportedLocale;
}) {
  if (meeting.status !== "interrupted") return null;
  return (
    <Callout
      intent="warning"
      title={t({
        en: "The session that began {when} was cut off",
        zh: "{when} 开始的工作中断了",
      }).replace("{when}", sessionLabel(meeting, locale))}
    >
      <div css={stack.item}>
        {meeting.interruptNote === null ? null : (
          <MarkdownText>{meeting.interruptNote}</MarkdownText>
        )}
        <Text as="p" look="bodySmall" measure="none">
          {t({
            en: "Approved orders stay live. A start by hand carries this session on, and the daily start begins a new one.",
            zh: "已批准的订单仍然有效。手动开工会接着这次继续，每天的定时开工则开始新的一次。",
          })}
        </Text>
      </div>
    </Callout>
  );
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
  meeting: LatestMeeting;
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
  const [desk, stamp] = await Promise.all([
    loadDesk(db, { provider: marketProviderFor(devLocalDbDir()) }),
    loadDeskStamp(db),
  ]);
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
      <div css={stack.group}>
        {desk.startFailure === null ? null : (
          <StartFailureCallout failure={desk.startFailure} locale={locale} />
        )}
        {latestMeeting === null ? null : (
          <>
            <CutOffCallout meeting={latestMeeting} locale={locale} />
            <UnsolvedSeats
              meeting={latestMeeting}
              seatNames={seatNames}
              locale={locale}
            />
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
                  en: "It does not start while your computer is off or asleep.",
                  zh: "电脑关着或睡着时不会开工。",
                })}
              </Callout>
            ) : null}
          </>
        )}
        <Columns ratio="2:1">
          <div css={stack.group}>
            <FundHero fund={heroFund(state)} />
            <DeskTodo
              open={desk.open}
              cancelled={desk.cancelled}
              waiting={desk.waiting}
              pastLastDay={desk.pastLastDay}
              dividends={desk.dividends}
              splits={desk.splits}
              today={state.today}
              seatNames={seatNames}
            />
            {desk.corrections.length === 0 ? null : (
              <Disclosure
                look="card"
                summary={t({
                  en: "Prices of holdings the team corrected: {count}",
                  zh: "团队更正过的持仓价格：{count} 个",
                }).replace("{count}", String(desk.corrections.length))}
              >
                <div css={stack.item}>
                  <Text as="p" look="bodySmall" tone="muted" measure="none">
                    {t({
                      en: "The team found these closes wrong at the source. The fund's value uses the corrected price. If a basis does not convince you, revoke it.",
                      zh: "团队认为数据源的这些收盘价有误。基金估值按更正后的价格计算。如果你觉得依据不成立，可以撤销。",
                    })}
                  </Text>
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
                </div>
              </Disclosure>
            )}
          </div>
          {latestMeeting === null ? (
            <EmptyState
              icon={<CalendarBlankIcon weight="bold" />}
              title={t({
                en: "The team has not started yet",
                zh: "团队还没有开过工",
              })}
              description={t({
                en: "The team works on your computer; this site does not start it.",
                zh: "团队在你的电脑上工作，网站不会让它开工。",
              })}
            />
          ) : (
            <TeamCard session={latestMeeting} today={state.today} />
          )}
        </Columns>
      </div>
      <FlowBlock css={show.narrow}>
        <SignOutButton />
      </FlowBlock>
    </NavigationStack>
  );
}
