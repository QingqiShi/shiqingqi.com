"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Anchor } from "@tuja/ui/components/anchor";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { Columns } from "@tuja/ui/components/columns";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type {
  PassedStock,
  ReturnSpan,
  Scoreboard,
  Tally,
} from "../scoreboard/load-scoreboard.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { toneOf } from "./tone-of.ts";

function signedPct(pct: number | null): string {
  return pct === null ? "—" : formatPercent(pct, { signed: true });
}

function points(pct: number): string {
  return formatPercent(Math.abs(pct)).replace("%", "");
}

/** The S&P 500's return over a span, and how far the fund is ahead of it or behind it. */
function useAgainstIndex(): (span: ReturnSpan) => string {
  const sp500 = t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" });
  const ahead = t({ en: "{pts} pts ahead", zh: "领先 {pts} 个百分点" });
  const behind = t({ en: "{pts} pts behind", zh: "落后 {pts} 个百分点" });
  const level = t({ en: "level with it", zh: "与之持平" });
  return (span) => {
    const index = sp500.replace("{pct}", signedPct(span.sp500Pct));
    const { differencePct } = span;
    if (differencePct === null) return index;
    const gap =
      differencePct > 0
        ? ahead.replace("{pts}", points(differencePct))
        : differencePct < 0
          ? behind.replace("{pts}", points(differencePct))
          : level;
    return `${index} · ${gap}`;
  };
}

function FundStats({
  fund,
  spending,
  limit,
}: {
  fund: Scoreboard["fund"];
  spending: Scoreboard["spending"];
  limit: Scoreboard["purchaseLimit"];
}) {
  const locale = useLocale();
  const againstIndex = useAgainstIndex();
  const toCover = spending.yearlyReturnToCoverPct;
  return (
    <div css={stack.item}>
      {fund === null ? null : (
        <StatGroup>
          <Stat
            label={t({
              en: "Return after costs since {date}",
              zh: "{date} 起扣除费用后回报",
            }).replace(
              "{date}",
              displayDate(fund.sinceStart.from, locale, "day"),
            )}
            value={signedPct(fund.sinceStart.fundPct)}
            intent={
              fund.sinceStart.fundPct === null
                ? "default"
                : toneOf(fund.sinceStart.fundPct, 1)
            }
            detail={againstIndex(fund.sinceStart)}
          />
          {fund.last30Days === null ? null : (
            <Stat
              label={t({ en: "Last 30 days", zh: "近 30 天" })}
              value={signedPct(fund.last30Days.fundPct)}
              intent={
                fund.last30Days.fundPct === null
                  ? "default"
                  : toneOf(fund.last30Days.fundPct, 1)
              }
              detail={againstIndex(fund.last30Days)}
            />
          )}
          <Stat
            label={t({ en: "Invested", zh: "已投资" })}
            value={formatPercent(fund.investedPct)}
            detail={t({ en: "Cash {pct}", zh: "现金 {pct}" }).replace(
              "{pct}",
              formatPercent(fund.cashPct),
            )}
          />
        </StatGroup>
      )}
      <StatGroup>
        {fund === null ? null : (
          <Stat
            label={
              fund.costOfCash.usd < 0
                ? t({
                    en: "Cost of cash: negative, so it saved",
                    zh: "现金的代价：为负，即省下了",
                  })
                : t({ en: "Cost of cash", zh: "现金的代价" })
            }
            value={formatMoney(fund.costOfCash.usd, {
              whole: Math.abs(fund.costOfCash.usd) >= 1000,
            })}
            detail={t({
              en: "{pct} of net value, against the S&P 500",
              zh: "占净值 {pct}，相对标普 500",
            }).replace(
              "{pct}",
              fund.costOfCash.pctOfNetValue === null
                ? "—"
                : formatPercent(fund.costOfCash.pctOfNetValue),
            )}
          />
        )}
        <Stat
          label={t({ en: "Spent this month", zh: "本月花费" })}
          value={formatMoney(spending.thisMonthUsd)}
          detail={
            toCover === null
              ? t({ en: "{usd} in 30 days", zh: "30 天 {usd}" }).replace(
                  "{usd}",
                  formatMoney(spending.last30DaysUsd),
                )
              : t({
                  en: "{usd} in 30 days, which takes {pct} a year to cover",
                  zh: "30 天 {usd}，每年要赚 {pct} 才能覆盖",
                })
                  .replace("{usd}", formatMoney(spending.last30DaysUsd))
                  .replace("{pct}", formatPercent(toCover))
          }
        />
        <Stat
          label={t({ en: "Limit for one stock", zh: "单只股票上限" })}
          value={formatPercent(limit.limitPct, { digits: 0 })}
          detail={
            <>
              {t({
                en: "Half the Kelly bet at a {rate} hit rate. The rate starts at 60% and moves with the cases to own a stock written at 60% confidence or more, once their base date has passed: {hits} of {judged} closed at or above the base price.",
                zh: "按 {rate} 的命中率取凯利仓位的一半。命中率从 60% 起，随把握在 60% 以上、基准日期已过的买入论点变化：{judged} 个里有 {hits} 个在基准日期收盘不低于基准价。",
              })
                .replace(
                  "{rate}",
                  formatPercent(limit.hitRate * 100, { digits: 0 }),
                )
                .replace("{hits}", String(limit.hits))
                .replace("{judged}", String(limit.judged))}{" "}
              <Anchor
                href={getLocalePath("/risk", locale)}
                newTabLabel=""
                tone="muted"
                linkComponent={TabViewLink}
              >
                {t({ en: "All the limits", zh: "全部限额" })}
              </Anchor>
            </>
          }
        />
      </StatGroup>
    </div>
  );
}

function PassedRow({
  stock,
  heldPct,
}: {
  stock: PassedStock;
  heldPct: number | undefined;
}) {
  const locale = useLocale();
  return (
    <ListRow
      href={getLocalePath(`/cases/${encodeURIComponent(stock.symbol)}`, locale)}
      linkComponent={TabViewLink}
      detail={t({ en: "Passed {date}", zh: "{date} 放弃" }).replace(
        "{date}",
        displayDate(stock.passedOn, locale, "day"),
      )}
      value={signedPct(stock.returnPct)}
      valueDetail={t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" }).replace(
        "{pct}",
        signedPct(stock.sp500Pct),
      )}
      extra={
        heldPct === undefined ? undefined : (
          <Text as="span" look="bodySmall" measure="none">
            {t({
              en: "Held: {pct} of the fund",
              zh: "仍持有，仓位 {pct}",
            }).replace("{pct}", formatPercent(heldPct))}
          </Text>
        )
      }
    >
      {stock.symbol}
    </ListRow>
  );
}

function tallyLine(template: string, tally: Tally): string {
  return template
    .replace("{right}", String(tally.right))
    .replace("{wrong}", String(tally.wrong));
}

function Record({ judgement }: { judgement: Scoreboard["judgement"] }) {
  const overdue = judgement.cases.overdue + judgement.cashViews.overdue;
  return (
    <div css={stack.text}>
      <Text as="p" look="bodySmall" measure="none">
        {tallyLine(
          t({
            en: "Cases: {right} right, {wrong} wrong",
            zh: "投资论点：对 {right} 个，错 {wrong} 个",
          }),
          judgement.cases,
        )}
      </Text>
      <Text as="p" look="bodySmall" measure="none">
        {tallyLine(
          t({
            en: "Cash views: {right} right, {wrong} wrong",
            zh: "现金判断：对 {right} 个，错 {wrong} 个",
          }),
          judgement.cashViews,
        )}
      </Text>
      {overdue === 0 ? null : (
        <Text as="p" look="bodySmall" tone="warning" measure="none">
          {t({
            en: "Overdue, with the proof or check date passed and no score: {n}",
            zh: "逾期（验证日或检验日已过，还没有判定）：{n} 个",
          }).replace("{n}", String(overdue))}
        </Text>
      )}
    </div>
  );
}

/** How many passed-on stocks the Desk lists besides those the fund still holds: those that beat the S&P 500 by most. The Cases page lists every one. */
const PASSED_SHOWN = 5;

/**
 * The scoreboard at the top of the Desk: the fund against its goal, what
 * its cash cost, its spending, the limit for one stock, the stocks it
 * passed on and the record of its judgements.
 */
export function ScoreboardView({
  board,
  heldPct,
}: {
  board: Scoreboard;
  /** The fund's weight in each stock it holds, in percent of the net asset value. */
  heldPct: Readonly<Record<string, number>>;
}) {
  const locale = useLocale();
  const { passed } = board;
  const asOfClose = board.fund?.asOfClose ?? null;
  const goal = t({
    en: "The goal: a return after the team's costs far above the S&P 500's.",
    zh: "目标：扣除团队费用后的回报远高于标普 500。",
  });
  const shown = passed.stocks.filter(
    (stock, index) =>
      index < PASSED_SHOWN || Object.hasOwn(heldPct, stock.symbol),
  );
  const hidden = passed.stocks.length - shown.length;
  return (
    <Section
      level={2}
      look="heading"
      title={t({ en: "Scoreboard", zh: "记分牌" })}
      description={
        asOfClose === null
          ? goal
          : `${goal} ${t({
              en: "Figures at the close of {date}.",
              zh: "数字按 {date} 收盘计。",
            }).replace("{date}", displayDate(asOfClose, locale, "day"))}`
      }
    >
      <div css={stack.item}>
        <FundStats
          fund={board.fund}
          spending={board.spending}
          limit={board.purchaseLimit}
        />
        <Card padding="sm">
          <Columns ratio="2:1">
            <Section
              level={3}
              look="label"
              title={t({ en: "Passed on", zh: "放弃的股票" })}
              description={
                passed.stocks.length === 0
                  ? t({
                      en: "The fund has not passed on a stock yet.",
                      zh: "基金还没有放弃过股票。",
                    })
                  : t({
                      en: "{beat} of {n} beat the S&P 500 since the fund passed on them.",
                      zh: "{n} 只里有 {beat} 只在放弃后跑赢了标普 500。",
                    })
                      .replace("{beat}", String(passed.beatSp500))
                      .replace("{n}", String(passed.stocks.length))
              }
            >
              {passed.stocks.length === 0 ? null : (
                <List>
                  {shown.map((stock) => (
                    <PassedRow
                      key={stock.symbol}
                      stock={stock}
                      heldPct={heldPct[stock.symbol]}
                    />
                  ))}
                </List>
              )}
              {hidden <= 0 ? null : (
                <Text as="p" look="bodySmall" tone="muted" measure="none">
                  {t({
                    en: "{n} more on the Cases page",
                    zh: "其余 {n} 只在投资论点页",
                  }).replace("{n}", String(hidden))}
                </Text>
              )}
            </Section>
            <div css={stack.item}>
              <Section
                level={3}
                look="label"
                title={t({ en: "Judgement record", zh: "判断记录" })}
              >
                <Record judgement={board.judgement} />
              </Section>
              <div>
                <Button
                  href={getLocalePath("/cases", locale)}
                  look="outline"
                  size="sm"
                  icon={<ArrowRightIcon weight="bold" />}
                >
                  {t({ en: "All cases", zh: "全部投资论点" })}
                </Button>
              </div>
            </div>
          </Columns>
        </Card>
      </div>
    </Section>
  );
}
