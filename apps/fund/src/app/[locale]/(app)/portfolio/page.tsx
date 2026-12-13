import { ChartLineIcon } from "@phosphor-icons/react/dist/ssr/ChartLine";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ClockCounterClockwise";
import { CoinsIcon } from "@phosphor-icons/react/dist/ssr/Coins";
import { HourglassIcon } from "@phosphor-icons/react/dist/ssr/Hourglass";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { Columns } from "@tuja/ui/components/columns";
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
import { CloseCorrections } from "#src/fund/ui/close-corrections.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { RecordDividendButton } from "#src/fund/ui/dividend-form.tsx";
import { formatMoney } from "#src/fund/ui/format-money.ts";
import { FundHeadline } from "#src/fund/ui/fund-headline.tsx";
import { LiveCashWeight, LivePrices } from "#src/fund/ui/live-prices.tsx";
import { NavChart } from "#src/fund/ui/nav-chart.tsx";
import { OrderRows } from "#src/fund/ui/order-rows.tsx";
import { RecordSplitButton } from "#src/fund/ui/own-split-form.tsx";
import { LotList, PositionsView } from "#src/fund/ui/positions-view.tsx";
import { SignedMoney } from "#src/fund/ui/signed-money.tsx";
import { SpinOffButton } from "#src/fund/ui/spin-off-button.tsx";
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
  const held = view.positions.map(({ symbol, name }) => ({ symbol, name }));
  const { portfolio, deposit, start } = state;
  const hasCash = deposit !== null;
  const heldAtStart = view.lots.some((lot) => lot.heldAtStart);

  return (
    <LivePrices book={state.bookStamp}>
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
              ? (heldAtStart && start !== null
                  ? t({
                      en: "Each lot must be held {n} days before it can be sold. A lot held at the fund's start costs its close of {date}, the close before the start.",
                      zh: "每批股票须持有 {n} 天后才能卖出。基金起步时已持有的股票，成本按起步前一个收盘日 {date} 的收盘价计。",
                    }).replace(
                      "{date}",
                      displayDate(start.baseDate, locale, "dayYear"),
                    )
                  : t({
                      en: "Each lot must be held {n} days before it can be sold.",
                      zh: "每批股票须持有 {n} 天后才能卖出。",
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
        </Section>
        {view.lots.length === 0 ? null : (
          <Section
            level={3}
            title={t({
              en: "Lots and when they become sellable",
              zh: "每批股票的可卖日",
            })}
            description={t({
              en: "Each buy is a lot. A lot can be sold from {n} days after the day it was bought.",
              zh: "每次买入是一批。每批从买入那天起满 {n} 天后才能卖出。",
            }).replace("{n}", String(TRADING_TERMS.minHoldDays))}
          >
            <LotList lots={view.lots} />
          </Section>
        )}
        <Columns>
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
                    displayDate(start.date, locale, "dayYear"),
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
                        ? displayDate(deposit.date, locale, "dayYear")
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
                              displayDate(deposit.date, locale, "dayYear"),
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
                      displayDate(start.baseDate, locale, "dayYear"),
                    )
                    .replace(
                      "{date}",
                      displayDate(start.date, locale, "dayYear"),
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
            title={t({ en: "Open orders", zh: "开着的订单" })}
          >
            {view.openOrders.length > 0 ? (
              <OrderRows kind="open" orders={view.openOrders} />
            ) : (
              <EmptyState
                icon={<HourglassIcon weight="bold" />}
                title={t({ en: "No open orders", zh: "没有开着的订单" })}
                description={t({
                  en: "An approved order stays open until all of it fills, its last day passes or the portfolio manager cancels it. A partial fill leaves the rest open.",
                  zh: "已批准的订单会一直开着，直到全部成交、过了最后一天，或被基金经理撤单。部分成交后，其余部分继续开着。",
                })}
              />
            )}
          </Section>
        </Columns>
        <Section
          level={2}
          look="heading"
          title={t({ en: "Fills", zh: "成交记录" })}
        >
          {view.fills.length > 0 ? (
            <OrderRows kind="fills" fills={view.fills} />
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
            title={t({ en: "Correct a close", zh: "修正收盘价" })}
            description={t({
              en: "The fund is valued at the data source's closes. When one is wrong, enter the right one. Every page and the team's figures then use your value until you delete it. Delete it once the source has the right close.",
              zh: "基金按数据源的收盘价估值。某个收盘价有误时，填上正确的：在你删除之前，所有页面和团队看到的数字都按它算；等数据源改正了，再删除。",
            })}
          >
            <CloseCorrections
              symbols={corrections.symbols}
              items={corrections.items}
              today={state.today}
            />
          </Section>
        )}
      </NavigationStack>
    </LivePrices>
  );
}
