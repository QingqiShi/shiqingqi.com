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
import { TRADING_TERMS } from "#src/fund/trading-terms.ts";
import { CloseCorrections } from "#src/fund/ui/close-corrections.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { formatMoney } from "#src/fund/ui/format-money.ts";
import { FundFigures, FundFiguresNote } from "#src/fund/ui/fund-figures.tsx";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { LiveCashWeight, LivePrices } from "#src/fund/ui/live-prices.tsx";
import { NavChart, NavChartNotes } from "#src/fund/ui/nav-chart.tsx";
import { RecordEntryRow } from "#src/fund/ui/record-entry-row.tsx";
import { SignedMoney } from "#src/fund/ui/signed-money.tsx";
import { StandingRows } from "#src/fund/ui/standing-rows.tsx";
import { TeamExpensesRow } from "#src/fund/ui/team-expenses-row.tsx";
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
  return (
    <Text as="p" tone="muted">
      {state.deposit === null
        ? t({ en: "The fund has no cash yet.", zh: "基金还没有资金。" })
        : state.start === null
          ? t({
              en: "The fund starts at the team's first session, and the line at the close before it.",
              zh: "基金从团队的第一次工作起步，走势线从那次工作前一个收盘日开始。",
            })
          : t({
              en: "The line starts after the fund's second close.",
              zh: "基金有两个收盘价之后，走势线就会出现。",
            })}
    </Text>
  );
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
  const { portfolio, deposit, start } = state;
  const close = navClose(portfolio.positions);
  const fund = {
    nav: portfolio.nav,
    teamExpenses: state.teamExpenses,
    returnPct: state.returnPct,
    benchmarkPct: state.benchmarkReturnPct,
  };
  const day = (date: string) => displayDate(date, locale, "dayYear");
  const title = t({ en: "Performance and accounts", zh: "表现与账目" });
  const asOfClose = standing.fund?.asOfClose ?? null;

  return (
    <LivePrices book={state.bookStamp} newestClose={state.newestClose}>
      <Today date={state.today}>
        <PageStack label={title} css={pageColumn.settings}>
          <PageHeader title={title} />
          <div css={stack.item}>
            {deposit === null ? null : <FundFigures fund={fund} />}
            {state.history.length < 2 ? (
              <NoLine state={state} />
            ) : (
              <>
                <NavChart points={chartPoints(state.history)} close={close} />
                <Disclosure
                  look="inline"
                  summary={t({
                    en: "How this is worked out",
                    zh: "这些数字怎么算",
                  })}
                >
                  <div css={stack.item}>
                    <FundFiguresNote fund={fund} />
                    <NavChartNotes comparable={state.benchmarkComparable} />
                  </div>
                </Disclosure>
              </>
            )}
          </div>
          {deposit === null ? null : (
            <Section level={2} title={t({ en: "Account", zh: "账户" })}>
              <List form="plain">
                <ListRow
                  value={formatMoney(portfolio.cash)}
                  detail={<LiveCashWeight atClose={portfolio.cashWeightPct} />}
                >
                  {t({ en: "Cash", zh: "现金" })}
                </ListRow>
                {start === null ? (
                  <ListRow
                    wrap
                    value={formatMoney(deposit.amountUsd)}
                    detail={depositDetail(deposit, day(deposit.date))}
                  >
                    {t({ en: "Starting deposit", zh: "起始资金" })}
                  </ListRow>
                ) : (
                  <ListRow
                    wrap
                    value={formatMoney(start.value)}
                    detail={t({
                      en: "At the close of {date}",
                      zh: "按 {date}收盘计",
                    }).replace("{date}", day(start.baseDate))}
                  >
                    {t({ en: "Value at the start", zh: "起步时的价值" })}
                  </ListRow>
                )}
                <ListRow
                  value={<SignedMoney amount={portfolio.realisedPnl} />}
                  detail={t({
                    en: "From shares sold, after commissions",
                    zh: "来自已卖出的股票，已扣手续费",
                  })}
                >
                  {t({ en: "Realised profit", zh: "已实现盈亏" })}
                </ListRow>
                <ListRow
                  value={formatMoney(portfolio.dividends)}
                  detail={t({ en: "After tax", zh: "扣税后" })}
                >
                  {t({ en: "Dividends", zh: "股息" })}
                </ListRow>
                <ListRow
                  value={formatMoney(portfolio.dividendTaxWithheld)}
                  detail={t({
                    en: "{rate} of each dividend, kept by the US",
                    zh: "每笔股息的 {rate}，由美国预扣",
                  }).replace(
                    "{rate}",
                    `${String(Math.round(TRADING_TERMS.dividendWithholdingTax * 100))}%`,
                  )}
                >
                  {t({ en: "Withholding tax", zh: "预扣税" })}
                </ListRow>
                <ListRow value={formatMoney(portfolio.fees)}>
                  {t({ en: "Commissions", zh: "手续费" })}
                </ListRow>
                <TeamExpensesRow
                  total={state.teamExpenses}
                  expenses={expenses}
                  agentNames={agentNames}
                />
              </List>
            </Section>
          )}
          <Section
            level={2}
            title={t({ en: "How it is doing", zh: "做得怎么样" })}
            description={
              asOfClose === null
                ? undefined
                : t({
                    en: "At the close of {date}",
                    zh: "按 {date}收盘计",
                  }).replace("{date}", day(asOfClose))
            }
          >
            <StandingRows standing={standing} />
          </Section>
          {corrections.items.length === 0 ? null : (
            <Section
              level={2}
              title={t({ en: "Closes you corrected", zh: "你修正过的收盘价" })}
              description={t({
                en: "Every figure uses these until you delete them.",
                zh: "在你删除之前，所有数字都按它们算。",
              })}
            >
              <CloseCorrections items={corrections.items} />
            </Section>
          )}
          <Section level={2} title={t({ en: "More", zh: "更多" })}>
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
          </Section>
        </PageStack>
      </Today>
    </LivePrices>
  );
}
