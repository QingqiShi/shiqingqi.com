"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import type { ReactNode } from "react";
import type { ReturnSpan, Standing } from "../scoreboard/load-scoreboard.ts";
import { TRADING_TERMS } from "../trading-terms.ts";
import type { ValuedPortfolio } from "../types.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { ExpensesByAgent } from "../views/load-expenses-by-agent.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent, formatPoints, formatReturn } from "./format-percent.ts";
import { LiveCashWeight } from "./live-prices.tsx";
import { SignedPercent } from "./signed-percent.tsx";
import { TeamExpensesRow } from "./team-expenses-row.tsx";

/** The S&P 500's return over a span, and how far the fund is ahead of it or behind it. */
function useAgainstIndex(): (span: ReturnSpan) => string {
  const sp500 = t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" });
  const ahead = t({ en: "{pts} points ahead", zh: "多 {pts} 个百分点" });
  const behind = t({ en: "{pts} points behind", zh: "少 {pts} 个百分点" });
  const level = t({ en: "level with it", zh: "与之持平" });
  return (span) => {
    const index = sp500.replace("{pct}", formatReturn(span.sp500Pct));
    const { differencePct } = span;
    if (differencePct === null) return index;
    const gap =
      differencePct > 0
        ? ahead.replace("{pts}", formatPoints(Math.abs(differencePct)))
        : differencePct < 0
          ? behind.replace("{pts}", formatPoints(Math.abs(differencePct)))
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

/** What the fund holds in cash and what that cost, its last 30 days, what its team costs, the tax on its dividends, and the record of its judgements. */
export function StandingRows({
  standing,
  portfolio,
  expenses,
  agentNames,
  children,
}: {
  standing: Standing;
  /** At the closes; null until money is put in. */
  portfolio: Pick<
    ValuedPortfolio,
    "cash" | "cashWeightPct" | "dividendTaxWithheld"
  > | null;
  expenses: ExpensesByAgent;
  agentNames: AgentNames;
  /** Rows that follow the one of the cash. */
  children?: ReactNode;
}) {
  const againstIndex = useAgainstIndex();
  const { fund, spending, judgement } = standing;
  return (
    <List form="plain">
      {portfolio === null ? null : (
        <ListRow
          value={formatMoney(portfolio.cash)}
          detail={<LiveCashWeight atClose={portfolio.cashWeightPct} />}
        >
          {t({ en: "Cash", zh: "现金" })}
        </ListRow>
      )}
      {children}
      {fund === null ? null : (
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
      )}
      {fund?.last30Days == null ? null : (
        <ListRow
          wrap
          value={<SignedPercent value={fund.last30Days.fundPct} />}
          detail={againstIndex(fund.last30Days)}
        >
          {t({ en: "Last 30 days", zh: "近 30 天" })}
        </ListRow>
      )}
      <TeamExpensesRow
        spending={spending}
        expenses={expenses}
        agentNames={agentNames}
      />
      {portfolio === null ? null : (
        <ListRow
          wrap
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
      )}
      <JudgementRow judgement={judgement} />
    </List>
  );
}
