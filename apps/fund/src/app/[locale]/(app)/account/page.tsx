import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { navClose } from "#src/fund/ledger/nav-close.ts";
import { loadStanding } from "#src/fund/scoreboard/load-scoreboard.ts";
import { CloseCorrections } from "#src/fund/ui/close-corrections.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { formatMoney } from "#src/fund/ui/format-money.ts";
import { FundFiguresNote } from "#src/fund/ui/fund-figures-note.tsx";
import { FundMade, FundValue } from "#src/fund/ui/fund-made.tsx";
import { IndexGap, ReturnsLine } from "#src/fund/ui/index-gap.tsx";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { LivePrices } from "#src/fund/ui/live-prices.tsx";
import { MoneyFlowChart } from "#src/fund/ui/money-flow-chart.tsx";
import { NavChart, NavChartNotes } from "#src/fund/ui/nav-chart.tsx";
import { RecordEntryRow } from "#src/fund/ui/record-entry-row.tsx";
import { SignedMoney } from "#src/fund/ui/signed-money.tsx";
import { StandingRows } from "#src/fund/ui/standing-rows.tsx";
import { Today } from "#src/fund/ui/today.tsx";
import { chartPoints } from "#src/fund/views/chart-points.ts";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadCloseCorrections } from "#src/fund/views/load-close-corrections.ts";
import { loadEntryChoices } from "#src/fund/views/load-entry-choices.ts";
import { loadExpensesByAgent } from "#src/fund/views/load-expenses-by-agent.ts";
import {
  loadFundState,
  type FundState,
} from "#src/fund/views/load-fund-state.ts";
import { PageStack } from "#src/shell/page-stack.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Performance and accounts", zh: "表现与账目" }) };
}

/** Why the fund has no line yet. */
function NoLine({ state }: { state: FundState }) {
  return state.deposit === null
    ? t({ en: "The fund has no cash yet.", zh: "基金还没有资金。" })
    : state.start === null
      ? t({
          en: "The fund starts at the team's first session, and the line at the close before it.",
          zh: "基金从团队的第一次工作起步，走势线从那次工作前一个收盘日开始。",
        })
      : t({
          en: "The line starts after the fund's second close.",
          zh: "基金有两个收盘价之后，走势线就会出现。",
        });
}

function depositDetail(
  { gbpAmount, gbpUsd }: NonNullable<FundState["deposit"]>,
  day: string,
): string {
  return gbpAmount === null || gbpUsd === null
    ? day
    : t({
        en: "{gbp} at {rate} USD per GBP, {date}",
        zh: "{gbp}，按 1 英镑兑 {rate} 美元换算，{date}",
      })
        .replace("{gbp}", `£${gbpAmount.toLocaleString("en-GB")}`)
        .replace(
          "{rate}",
          gbpUsd.toLocaleString("en-US", {
            minimumFractionDigits: 4,
            maximumFractionDigits: 4,
          }),
        )
        .replace("{date}", day);
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/account");
  const db = getFundDb();
  const [state, corrections, expenses, agentNames] = await Promise.all([
    loadFundState(db),
    loadCloseCorrections(db),
    loadExpensesByAgent(db),
    loadAgentNames(db),
  ]);
  const [standing, choices] = await Promise.all([
    loadStanding(db, { today: state.today, state }),
    loadEntryChoices(db, state),
  ]);
  const { portfolio, deposit, start, invested } = state;
  const fund = {
    nav: portfolio.nav,
    teamExpenses: state.teamExpenses,
    returnPct: state.returnPct,
    benchmarkPct: state.benchmarkReturnPct,
  };
  const day = (date: string) => displayDate(date, locale, "dayYear");
  const title = t({ en: "Performance and accounts", zh: "表现与账目" });
  const asOfClose = standing.fund?.asOfClose ?? null;
  const book =
    deposit === null || start === null || invested === null
      ? null
      : {
          startValue: start.value,
          startedAt: start.baseDate,
          invested,
          dividends: portfolio.dividends,
          fees: portfolio.fees,
          realisedPnl: portfolio.realisedPnl,
        };
  const hasLine = state.history.length >= 2;

  return (
    <LivePrices book={state.bookStamp} newestClose={state.newestClose}>
      <Today date={state.today}>
        <PageStack label={title} css={pageColumn.settings}>
          <div css={stack.item}>
            <PageHeader title={title} />
            {deposit === null ? (
              <Text as="p" tone="muted">
                <NoLine state={state} />
              </Text>
            ) : book === null ? (
              <FundValue fund={fund}>
                <NoLine state={state} />
              </FundValue>
            ) : (
              <FundMade fund={fund} book={book} />
            )}
          </div>
          {book === null ? null : (
            <>
              <Section
                level={2}
                look="heading"
                title={t({
                  en: "Where it came from, where it went",
                  zh: "钱从哪来，花在哪",
                })}
              >
                <MoneyFlowChart fund={fund} book={book} />
              </Section>
              <Section
                level={2}
                look="heading"
                title={t({
                  en: "Against the S&P 500",
                  zh: "和标普 500 比",
                })}
                description={<ReturnsLine fund={fund} />}
                actions={<IndexGap fund={fund} />}
              >
                {hasLine ? (
                  <NavChart
                    points={chartPoints(state.history)}
                    close={navClose(portfolio.positions)}
                  />
                ) : (
                  <Text as="p" tone="muted">
                    <NoLine state={state} />
                  </Text>
                )}
                <Disclosure
                  look="inline"
                  summary={t({
                    en: "How this is worked out",
                    zh: "这些数字怎么算",
                  })}
                >
                  <div css={stack.item}>
                    <FundFiguresNote fund={fund} />
                    {hasLine ? (
                      <NavChartNotes comparable={state.benchmarkComparable} />
                    ) : null}
                  </div>
                </Disclosure>
              </Section>
            </>
          )}
          <Section
            level={2}
            look="heading"
            title={t({ en: "Other figures", zh: "其他数字" })}
            description={
              asOfClose === null
                ? undefined
                : (standing.fund?.last30Days == null
                    ? t({
                        en: "What keeping cash cost or saved is at the close of {date}.",
                        zh: "留现金的得失按 {date}收盘计。",
                      })
                    : t({
                        en: "What keeping cash cost or saved and the last 30 days are at the close of {date}.",
                        zh: "留现金的得失和近 30 天按 {date}收盘计。",
                      })
                  ).replace("{date}", day(asOfClose))
            }
          >
            <StandingRows
              standing={standing}
              portfolio={
                deposit === null
                  ? null
                  : {
                      cash: portfolio.cash,
                      cashWeightPct: portfolio.cashWeightPct,
                      dividendTaxWithheld: portfolio.dividendTaxWithheld,
                    }
              }
              expenses={expenses}
              agentNames={agentNames}
            >
              {deposit === null || start !== null ? null : (
                <>
                  <ListRow
                    wrap
                    value={formatMoney(deposit.amountUsd)}
                    detail={depositDetail(deposit, day(deposit.date))}
                  >
                    {t({ en: "Starting deposit", zh: "起始资金" })}
                  </ListRow>
                  {portfolio.realisedPnl === 0 ? null : (
                    <ListRow
                      value={<SignedMoney amount={portfolio.realisedPnl} />}
                      detail={t({
                        en: "From shares sold, after commissions",
                        zh: "来自已卖出的股票，已扣手续费",
                      })}
                    >
                      {t({ en: "Realised profit", zh: "已实现盈亏" })}
                    </ListRow>
                  )}
                  {portfolio.dividends === 0 ? null : (
                    <ListRow
                      value={formatMoney(portfolio.dividends)}
                      detail={t({ en: "After tax", zh: "扣税后" })}
                    >
                      {t({ en: "Dividends", zh: "股息" })}
                    </ListRow>
                  )}
                  {portfolio.fees === 0 ? null : (
                    <ListRow value={formatMoney(portfolio.fees)}>
                      {t({ en: "Commissions", zh: "手续费" })}
                    </ListRow>
                  )}
                </>
              )}
            </StandingRows>
          </Section>
          {corrections.items.length === 0 ? null : (
            <Section
              level={2}
              look="heading"
              title={t({ en: "Closes you corrected", zh: "你修正过的收盘价" })}
              description={t({
                en: "Every figure uses these until you delete them.",
                zh: "在你删除之前，所有数字都按它们算。",
              })}
            >
              <CloseCorrections items={corrections.items} />
            </Section>
          )}
          <List form="plain">
            <LinkRow
              path="/account/trades"
              detail={t({
                en: "Orders, fills, dividends and splits",
                zh: "订单、成交、股息和拆股",
              })}
            >
              {t({ en: "Trades", zh: "买卖记录" })}
            </LinkRow>
            <LinkRow
              path="/account/limits"
              detail={t({
                en: "How much of one stock the fund may buy",
                zh: "一只股票最多能买多少",
              })}
            >
              {t({ en: "Limits and trading terms", zh: "限额与交易规则" })}
            </LinkRow>
            <RecordEntryRow
              choices={choices}
              symbols={corrections.symbols}
              today={state.today}
            />
          </List>
        </PageStack>
      </Today>
    </LivePrices>
  );
}
