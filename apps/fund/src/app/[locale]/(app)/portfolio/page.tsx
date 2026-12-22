import { ChartLineIcon } from "@phosphor-icons/react/dist/ssr/ChartLine";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ClockCounterClockwise";
import { CoinsIcon } from "@phosphor-icons/react/dist/ssr/Coins";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { navClose } from "#src/fund/ledger/nav-close.ts";
import { TRADING_TERMS } from "#src/fund/trading-terms.ts";
import {
  CloseCorrections,
  CorrectCloseButton,
} from "#src/fund/ui/close-corrections.tsx";
import { displayDateInYear } from "#src/fund/ui/display-date.ts";
import { RecordDividendButton } from "#src/fund/ui/dividend-form.tsx";
import { FillRows } from "#src/fund/ui/fill-rows.tsx";
import { formatMoney } from "#src/fund/ui/format-money.ts";
import { FundHeadline } from "#src/fund/ui/fund-headline.tsx";
import { LiveCashWeight, LivePrices } from "#src/fund/ui/live-prices.tsx";
import { NavChart } from "#src/fund/ui/nav-chart.tsx";
import { OpenOrdersLine } from "#src/fund/ui/open-orders-line.tsx";
import { RecordSplitButton } from "#src/fund/ui/own-split-form.tsx";
import { PositionsView } from "#src/fund/ui/positions-view.tsx";
import { SignedMoney } from "#src/fund/ui/signed-money.tsx";
import { SpinOffButton } from "#src/fund/ui/spin-off-button.tsx";
import { Today } from "#src/fund/ui/today.tsx";
import { loadCloseCorrections } from "#src/fund/views/load-close-corrections.ts";
import { loadFundState } from "#src/fund/views/load-fund-state.ts";
import { loadPortfolio } from "#src/fund/views/load-portfolio.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Portfolio", zh: "持仓" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/portfolio");
  const db = getFundDb();
  const state = await loadFundState(db);
  const view = await loadPortfolio(db, state);
  const corrections = await loadCloseCorrections(db);
  const noCorrections = corrections.items.length === 0;
  const held = view.positions.map(({ symbol, name }) => ({ symbol, name }));
  const { portfolio, deposit, start } = state;
  const hasCash = deposit !== null;

  return (
    <LivePrices book={state.bookStamp} newestClose={state.newestClose}>
      <Today date={state.today}>
        <NavigationStack
          label={t({ en: "Portfolio", zh: "持仓" })}
          css={pageColumn.report}
        >
          <PageHeader
            size="sm"
            title={t({ en: "Portfolio", zh: "持仓" })}
            description={t({
              en: "What the fund owns, what it is worth now, and how it compares with the benchmark.",
              zh: "基金持有什么、现在值多少，以及与基准相比表现如何。",
            })}
          />
          <FundHeadline
            fund={
              deposit === null
                ? null
                : {
                    nav: portfolio.nav,
                    teamExpenses: state.teamExpenses,
                    cash: portfolio.cash,
                    cashWeightPct: portfolio.cashWeightPct,
                    returnPct: state.returnPct,
                    benchmarkReturnPct: state.benchmarkReturnPct,
                    benchmarkComparable: state.benchmarkComparable,
                    close: navClose(portfolio.positions),
                    startedOn: start?.date ?? null,
                  }
            }
          />
          <Section
            level={2}
            look="heading"
            title={t({ en: "Fund against benchmark", zh: "基金与基准对比" })}
          >
            <Card>
              {state.history.length >= 2 ? (
                <NavChart
                  points={state.history}
                  comparable={state.benchmarkComparable}
                  close={navClose(portfolio.positions)}
                />
              ) : (
                <EmptyState
                  icon={<ChartLineIcon weight="bold" />}
                  title={t({ en: "No history yet", zh: "还没有走势" })}
                  description={
                    start !== null
                      ? t({
                          en: "The line starts after the fund's second close.",
                          zh: "基金有两个收盘价之后，走势线就会出现。",
                        })
                      : hasCash
                        ? t({
                            en: "The fund starts at the team's first session, and the line at the close before it.",
                            zh: "基金从团队的第一次工作起步，走势线从那次工作前一个收盘日开始。",
                          })
                        : t({
                            en: "The fund has no cash yet.",
                            zh: "基金还没有资金。",
                          })
                  }
                />
              )}
            </Card>
          </Section>
          <Section
            level={2}
            look="heading"
            title={t({ en: "Positions", zh: "持仓" })}
            actions={
              view.positions.length > 0 ? (
                <div css={cluster.tight}>
                  <RecordSplitButton
                    held={held}
                    unconfirmed={view.unconfirmedSplits}
                    today={state.today}
                  />
                  <SpinOffButton held={held} today={state.today} />
                </div>
              ) : undefined
            }
            description={
              view.positions.length > 0
                ? (view.heldAtStart && start !== null
                    ? t({
                        en: "Shares can be sold from {n} days after the day they were bought. Shares held at the fund's start cost their close of {date}, the close before the start.",
                        zh: "股票买入满 {n} 天后才能卖出。基金起步时已持有的股票，成本按起步前一个收盘日 {date} 的收盘价计。",
                      }).replace(
                        "{date}",
                        displayDateInYear(start.baseDate, locale, state.today),
                      )
                    : t({
                        en: "Shares can be sold from {n} days after the day they were bought.",
                        zh: "股票买入满 {n} 天后才能卖出。",
                      })
                  ).replace("{n}", String(TRADING_TERMS.minHoldDays))
                : undefined
            }
          >
            {view.positions.length > 0 ? (
              <PositionsView positions={view.positions} />
            ) : (
              <EmptyState
                icon={<CoinsIcon weight="bold" />}
                title={
                  hasCash
                    ? t({ en: "All in cash", zh: "全部为现金" })
                    : t({ en: "No holdings", zh: "还没有持仓" })
                }
                description={t({
                  en: "The fund holds no stock yet.",
                  zh: "基金还没有持有股票。",
                })}
                action={
                  <Button
                    href={getLocalePath("/", locale)}
                    look="outline"
                    size="sm"
                  >
                    {t({ en: "Go to the Desk", zh: "前往交易台" })}
                  </Button>
                }
              />
            )}
            <OpenOrdersLine count={view.openOrders} />
          </Section>
          <Section
            level={2}
            look="heading"
            title={t({ en: "Cash and income", zh: "现金与收益" })}
            description={
              start === null
                ? undefined
                : t({
                    en: "Cash is the account's. The rest counts from the fund's start on {date}.",
                    zh: "现金是账户的现金，其余各项从基金 {date} 起步时算起。",
                  }).replace(
                    "{date}",
                    displayDateInYear(start.date, locale, state.today),
                  )
            }
            actions={
              view.everHeld.length > 0 ? (
                <RecordDividendButton
                  stocks={view.everHeld}
                  waiting={view.waitingDividends}
                  today={state.today}
                />
              ) : undefined
            }
          >
            <List>
              <ListRow
                value={hasCash ? formatMoney(portfolio.cash) : "—"}
                detail={
                  hasCash ? (
                    <LiveCashWeight atClose={portfolio.cashWeightPct} />
                  ) : undefined
                }
              >
                {t({ en: "Cash", zh: "现金" })}
              </ListRow>
              {start === null ? (
                deposit === null ? null : (
                  <ListRow
                    wrap
                    value={formatMoney(deposit.amountUsd)}
                    detail={
                      deposit.gbpAmount === null || deposit.gbpUsd === null
                        ? displayDateInYear(deposit.date, locale, state.today)
                        : t({
                            en: "{gbp} at {rate} USD per GBP, {date}",
                            zh: "{gbp}，按 1 英镑兑 {rate} 美元换算，{date}",
                          })
                            .replace(
                              "{gbp}",
                              `£${deposit.gbpAmount.toLocaleString("en-GB")}`,
                            )
                            .replace(
                              "{rate}",
                              deposit.gbpUsd.toLocaleString("en-US", {
                                minimumFractionDigits: 4,
                                maximumFractionDigits: 4,
                              }),
                            )
                            .replace(
                              "{date}",
                              displayDateInYear(
                                deposit.date,
                                locale,
                                state.today,
                              ),
                            )
                    }
                  >
                    {t({ en: "Starting deposit", zh: "起始资金" })}
                  </ListRow>
                )
              ) : (
                <ListRow
                  wrap
                  value={formatMoney(start.value)}
                  detail={t({
                    en: "Cash and holdings at the close of {base}, before the team's first session on {date}",
                    zh: "{base} 收盘时的现金和持仓，即团队 {date} 第一次工作之前",
                  })
                    .replace(
                      "{base}",
                      displayDateInYear(start.baseDate, locale, state.today),
                    )
                    .replace(
                      "{date}",
                      displayDateInYear(start.date, locale, state.today),
                    )}
                >
                  {t({ en: "Value at the start", zh: "起步时的价值" })}
                </ListRow>
              )}
              <ListRow
                value={
                  <SignedMoney amount={portfolio.realisedPnl} look="body" />
                }
                detail={t({
                  en: "From shares sold, after commissions",
                  zh: "来自已卖出的股票，已扣手续费",
                })}
              >
                {t({ en: "Realised profit", zh: "已实现盈亏" })}
              </ListRow>
              <ListRow
                value={formatMoney(portfolio.dividends)}
                detail={t({
                  en: "After US withholding tax, as you recorded them",
                  zh: "扣除美国预扣税后，按你的录入",
                })}
              >
                {t({ en: "Dividends", zh: "股息" })}
              </ListRow>
              <ListRow
                value={formatMoney(portfolio.dividendTaxWithheld)}
                detail={t({
                  en: "{rate} of each dividend, withheld by the US",
                  zh: "每笔股息的 {rate}，由美国预扣",
                }).replace(
                  "{rate}",
                  `${String(Math.round(TRADING_TERMS.dividendWithholdingTax * 100))}%`,
                )}
              >
                {t({ en: "Withholding tax", zh: "预扣税" })}
              </ListRow>
              <ListRow
                value={formatMoney(portfolio.fees)}
                detail={t({
                  en: "Commissions on every fill",
                  zh: "每笔成交的手续费",
                })}
              >
                {t({ en: "Fees paid", zh: "已付手续费" })}
              </ListRow>
              <ListRow
                value={formatMoney(state.teamExpenses)}
                detail={t({
                  en: "The team's model usage at list price, not paid from cash",
                  zh: "团队的模型用量，按标价计算，不从现金支付",
                })}
              >
                {t({ en: "Team expenses", zh: "团队费用" })}
              </ListRow>
            </List>
          </Section>
          <Section
            level={2}
            look="heading"
            title={t({ en: "Fills", zh: "成交记录" })}
          >
            {view.fills.length > 0 ? (
              <FillRows fills={view.fills} />
            ) : (
              <EmptyState
                icon={<ClockCounterClockwiseIcon weight="bold" />}
                title={t({ en: "No fills yet", zh: "还没有成交" })}
                description={t({
                  en: "Each fill you record on the Desk is listed, newest first.",
                  zh: "你在交易台记录的每笔成交都会列出，最新的在前。",
                })}
              />
            )}
          </Section>
          {corrections.symbols.length === 0 ? null : (
            <Section
              level={2}
              look="heading"
              title={t({ en: "Close corrections", zh: "收盘价修正" })}
              description={
                noCorrections
                  ? t({
                      en: "For when the data source has a wrong close.",
                      zh: "数据源的收盘价有误时用。",
                    })
                  : t({
                      en: "Every page and the team's figures use these closes until you delete them.",
                      zh: "在你删除之前，所有页面和团队看到的数字都按这些收盘价算。",
                    })
              }
              actions={
                <CorrectCloseButton
                  symbols={corrections.symbols}
                  today={state.today}
                />
              }
            >
              {noCorrections ? null : (
                <CloseCorrections items={corrections.items} />
              )}
            </Section>
          )}
        </NavigationStack>
      </Today>
    </LivePrices>
  );
}
