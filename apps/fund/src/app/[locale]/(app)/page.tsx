import { t } from "@tuja/i18n";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Callout } from "@tuja/ui/components/callout";
import { Columns } from "@tuja/ui/components/columns";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { navClose } from "#src/fund/ledger/nav-close.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { loadScoreboard } from "#src/fund/scoreboard/load-scoreboard.ts";
import { loadTeamStart } from "#src/fund/team-start/load-team-start.ts";
import { latestStartRequest } from "#src/fund/team-start/request-start.ts";
import { DeskTodo } from "#src/fund/ui/desk-todo.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { FundHero, type HeroFund } from "#src/fund/ui/fund-hero.tsx";
import { InvestorNotesCard } from "#src/fund/ui/investor-notes-card.tsx";
import { LivePrices } from "#src/fund/ui/live-prices.tsx";
import { MarkdownText } from "#src/fund/ui/markdown-text.tsx";
import { ScoreboardView } from "#src/fund/ui/scoreboard-view.tsx";
import { sessionLabel } from "#src/fund/ui/session-label.ts";
import { TeamCard } from "#src/fund/ui/team-card.tsx";
import { TeamStartEmptyState } from "#src/fund/ui/team-start-actions.tsx";
import type { AgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import {
  loadDesk,
  type DeskView,
  type LatestTeamSession,
} from "#src/fund/views/load-desk.ts";
import type { FundState } from "#src/fund/views/load-fund-state.ts";
import { loadInvestorNotes } from "#src/fund/views/load-investor-notes.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Desk", zh: "交易台" }) };
}

function heroFund(state: FundState): HeroFund | null {
  const { portfolio, deposit } = state;
  if (deposit === null) return null;
  return {
    nav: portfolio.nav,
    teamExpenses: state.teamExpenses,
    cashWeightPct: portfolio.cashWeightPct,
    returnPct: state.returnPct,
    benchmarkReturnPct: state.benchmarkReturnPct,
    benchmarkComparable: state.benchmarkComparable,
    close: navClose(portfolio.positions),
    startedOn: state.start?.date ?? null,
    cash: portfolio.cash,
    points: state.history,
  };
}

function InterruptedCallout({
  teamSession,
  locale,
}: {
  teamSession: LatestTeamSession;
  locale: SupportedLocale;
}) {
  if (teamSession.status !== "interrupted") return null;
  return (
    <Callout
      intent="warning"
      title={t({
        en: "The session that began {when} was interrupted",
        zh: "{when} 开始的工作中断了",
      }).replace("{when}", sessionLabel(teamSession, locale))}
    >
      <div css={stack.item}>
        {teamSession.interruptNote === null ? null : (
          <MarkdownText>{teamSession.interruptNote}</MarkdownText>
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
            en: "This notice stays until a session begins or resumes.",
            zh: "等到有一次工作开始或接着进行，这条提示才会消失。",
          })}
        </Text>
      </div>
    </Callout>
  );
}

/** Escapes Markdown punctuation so that an agent's name shows as written. The PM named the analysts it hired before the team became one portfolio manager, so a name can contain such punctuation. */
function markdownLiteral(text: string): string {
  return text.replaceAll(/[!-/:-@[-`{-~]/g, "\\$&");
}

function UnsolvedAgents({
  teamSession,
  agentNames,
  locale,
}: {
  teamSession: LatestTeamSession;
  agentNames: AgentNames;
  locale: SupportedLocale;
}) {
  if (teamSession.unsolvedBesidesNote.length === 0) return null;
  const unavailableLine = t({
    en: "{name} could not work in it: {reason}",
    zh: "{name} 这次没能工作：{reason}",
  });
  return (
    <Callout
      intent="warning"
      title={t({
        en: "Not all of the team could work in the session that began {when}",
        zh: "{when} 开始的工作里有 agent 没能工作",
      }).replace("{when}", sessionLabel(teamSession, locale))}
    >
      <div css={stack.item}>
        {teamSession.unsolvedBesidesNote.map(({ agentId, reason }, index) => (
          <MarkdownText key={`${agentId}:${String(index)}`}>
            {unavailableLine
              .replace("{name}", () =>
                markdownLiteral(agentNames[agentId] ?? agentId),
              )
              .replace("{reason}", () => reason)}
          </MarkdownText>
        ))}
      </div>
    </Callout>
  );
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/");
  const db = getFundDb();
  const startRequest = latestStartRequest(db);
  const provider = marketProviderFor(devLocalDbDir());
  const deskLoad = loadDesk(db, { provider });
  const [desk, scoreboard, stamp, investorNotes, teamStart] = await Promise.all(
    [
      deskLoad,
      deskLoad.then(({ state }) =>
        loadScoreboard(db, {
          provider,
          now: new Date(),
          today: state.today,
          state,
        }),
      ),
      loadDeskStamp(db, startRequest),
      loadInvestorNotes(db),
      startRequest.then((request) => loadTeamStart(db, request)),
    ],
  );
  const { state, latestTeamSession, agentNames } = desk;

  const seed = await loadTeamTextSeed(locale, desk);
  return (
    <TeamTextSeed translations={seed}>
      <LivePrices book={state.bookStamp} newestClose={state.newestClose}>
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
              <StartFailureCallout
                failure={desk.startFailure}
                locale={locale}
              />
            )}
            {latestTeamSession === null ? null : (
              <>
                <InterruptedCallout
                  teamSession={latestTeamSession}
                  locale={locale}
                />
                <UnsolvedAgents
                  teamSession={latestTeamSession}
                  agentNames={agentNames}
                  locale={locale}
                />
                {!latestTeamSession.workedToday &&
                latestTeamSession.status !== "open" &&
                isTradingDay(state.today) ? (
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
                  agentNames={agentNames}
                />
              </div>
              <div css={stack.group}>
                {latestTeamSession === null ? (
                  <TeamStartEmptyState start={teamStart} />
                ) : (
                  <TeamCard
                    session={latestTeamSession}
                    today={state.today}
                    expenses={desk.teamExpenses}
                    agentNames={agentNames}
                    start={
                      latestTeamSession.status === "open"
                        ? undefined
                        : teamStart
                    }
                  />
                )}
                <InvestorNotesCard
                  notes={investorNotes.notes}
                  formerTeamNotes={investorNotes.formerTeamNotes}
                />
              </div>
            </Columns>
            <ScoreboardView
              board={scoreboard}
              heldPct={Object.fromEntries(
                state.portfolio.positions.map((position) => [
                  position.symbol,
                  position.weightPct,
                ]),
              )}
            />
          </div>
        </NavigationStack>
      </LivePrices>
    </TeamTextSeed>
  );
}
