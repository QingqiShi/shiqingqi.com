"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import type { ReturnSpan, Standing } from "../scoreboard/load-scoreboard.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { SignedPercent } from "./signed-percent.tsx";

function signedPct(pct: number | null): string {
  return pct === null ? "—" : formatPercent(pct, { signed: true });
}

function points(pct: number): string {
  return formatPercent(Math.abs(pct)).replace("%", "");
}

/** The S&P 500's return over a span, and how far the fund is ahead of it or behind it. */
function useAgainstIndex(): (span: ReturnSpan) => string {
  const sp500 = t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" });
  const ahead = t({ en: "{pts} points ahead", zh: "多 {pts} 个百分点" });
  const behind = t({ en: "{pts} points behind", zh: "少 {pts} 个百分点" });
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

function JudgementRow({ judgement }: { judgement: Standing["judgement"] }) {
  const right = judgement.cases.right + judgement.cashViews.right;
  const wrong = judgement.cases.wrong + judgement.cashViews.wrong;
  const overdue = judgement.cases.overdue + judgement.cashViews.overdue;
  const late = t({
    en: "{n} past the date and not judged yet",
    zh: "{n} 个过了日子还没判定",
  });
  return (
    <ListRow
      wrap
      value={
        right + wrong === 0
          ? t({ en: "None yet", zh: "还没有" })
          : t({
              en: "{right} right, {wrong} wrong",
              zh: "对 {right}，错 {wrong}",
            })
              .replace("{right}", String(right))
              .replace("{wrong}", String(wrong))
      }
      detail={
        overdue === 0 ? (
          t({ en: "On stocks and on cash", zh: "对股票和现金的判断" })
        ) : (
          <Text as="span" look="bodySmall" tone="warning">
            {late.replace("{n}", String(overdue))}
          </Text>
        )
      }
    >
      {t({ en: "The manager's calls", zh: "经理判断对错" })}
    </ListRow>
  );
}

/** How the fund does against its goal: its last 30 days, what its cash and its team cost, and the record of its judgements. */
export function StandingRows({ standing }: { standing: Standing }) {
  const againstIndex = useAgainstIndex();
  const { fund, spending, judgement } = standing;
  const toCover = spending.yearlyReturnToCoverPct;
  return (
    <List form="plain">
      {fund?.last30Days == null ? null : (
        <ListRow
          wrap
          value={<SignedPercent value={fund.last30Days.fundPct} />}
          detail={againstIndex(fund.last30Days)}
        >
          {t({ en: "Last 30 days", zh: "近 30 天" })}
        </ListRow>
      )}
      {fund === null ? null : (
        <>
          <ListRow
            value={formatPercent(fund.investedPct)}
            detail={t({ en: "The rest is cash", zh: "其余是现金" })}
          >
            {t({ en: "In stocks", zh: "投在股票里" })}
          </ListRow>
          <ListRow
            wrap
            value={formatMoney(Math.abs(fund.costOfCash.usd), {
              whole: Math.abs(fund.costOfCash.usd) >= 1000,
            })}
            detail={
              fund.costOfCash.pctOfNetValue === null
                ? undefined
                : t({
                    en: "{pct} of the value, against the S&P 500",
                    zh: "占净值 {pct}，和买标普 500 比",
                  }).replace(
                    "{pct}",
                    formatPercent(Math.abs(fund.costOfCash.pctOfNetValue)),
                  )
            }
          >
            {fund.costOfCash.usd < 0
              ? t({ en: "Keeping cash has saved", zh: "留现金少亏了" })
              : t({ en: "Keeping cash has cost", zh: "留现金少赚了" })}
          </ListRow>
        </>
      )}
      <ListRow
        wrap
        value={formatMoney(spending.last30DaysUsd)}
        detail={
          toCover === null
            ? undefined
            : t({
                en: "It takes {pct} a year to cover it",
                zh: "每年要多赚 {pct} 才能覆盖",
              }).replace("{pct}", formatPercent(toCover))
        }
      >
        {t({ en: "The team's cost in 30 days", zh: "团队 30 天花费" })}
      </ListRow>
      <ListRow value={formatMoney(spending.thisMonthUsd)}>
        {t({ en: "The team's cost this month", zh: "团队本月花费" })}
      </ListRow>
      <JudgementRow judgement={judgement} />
    </List>
  );
}
