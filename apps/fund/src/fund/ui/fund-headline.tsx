"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import {
  useBasisLabel,
  useBenchmarkStill,
  useLiveValuation,
} from "./live-prices.tsx";
import { toneOf } from "./tone-of.ts";
import { useNetValueSum } from "./use-net-value-sum.ts";

/** The fund valued at its closes, for `FundHeadline`. The value passed is null before the fund has cash. */
export interface HeadlineFund {
  nav: number;
  teamExpenses: number;
  cash: number;
  cashWeightPct: number;
  returnPct: number | null;
  benchmarkReturnPct: number | null;
  /** False when a deposit has no benchmark shares recorded (`shadowAccount`). */
  benchmarkComparable: boolean;
  /** The date of the closes that its value is based on; null when it holds no stock. */
  close: string | null;
  /** The fund's start (`FundStart`); null before it, when the headline shows the account with no return. */
  startedOn: string | null;
}

/**
 * The fund at a glance: its value, its return against the S&P 500 and its
 * cash, in USD. It uses the closes until the latest prices arrive
 * (`LivePrices`), and then those.
 */
export function FundHeadline({ fund }: { fund: HeadlineFund | null }) {
  const locale = useLocale();
  const live = useLiveValuation();
  const basis = useBasisLabel();
  const benchmarkStill = useBenchmarkStill();
  const netValueSum = useNetValueSum();
  const shown =
    fund === null || live === null
      ? fund
      : {
          ...fund,
          nav: live.nav,
          teamExpenses: live.teamExpenses,
          cash: live.cash,
          cashWeightPct: live.cashWeightPct,
          returnPct: live.returnPct,
          benchmarkReturnPct: live.benchmarkPct,
        };
  const benchmarkText =
    shown?.benchmarkReturnPct === null || shown === null
      ? null
      : t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" }).replace(
          "{pct}",
          formatPercent(shown.benchmarkReturnPct, { signed: true }),
        );
  const basisText = fund === null ? null : basis(fund.close);
  const sum =
    shown === null ? null : netValueSum(shown.nav, shown.teamExpenses);

  return (
    <StatGroup>
      <Stat
        label={t({ en: "Fund value", zh: "基金净值" })}
        value={
          shown === null
            ? "—"
            : formatMoney(netOfExpenses(shown.nav, shown.teamExpenses))
        }
        detail={
          shown === null ? (
            t({ en: "The fund has no cash yet.", zh: "基金还没有资金。" })
          ) : (
            <>
              {basisText !== null && (
                <>
                  {basisText}
                  <br />
                </>
              )}
              {sum !== null && (
                <>
                  {sum}
                  <br />
                </>
              )}
              {shown.startedOn === null
                ? t({
                    en: "The fund starts at the team's first session.",
                    zh: "基金从团队的第一次工作起步。",
                  })
                : t({ en: "Started {date}", zh: "{date} 起步" }).replace(
                    "{date}",
                    displayDate(shown.startedOn, locale, "dayYear"),
                  )}
            </>
          )
        }
      />
      <Stat
        label={t({ en: "Return since start", zh: "起步以来收益" })}
        value={
          shown?.returnPct === null || shown === null
            ? "—"
            : formatPercent(shown.returnPct, { signed: true })
        }
        intent={
          shown?.returnPct === null || shown === null
            ? "default"
            : toneOf(shown.returnPct, 1)
        }
        detail={
          shown !== null && !shown.benchmarkComparable ? (
            t({
              en: "The S&P 500 cannot be compared: a deposit was recorded without the index's price at that moment.",
              zh: "无法与标普 500 对比：有一笔入金没有记下当时的指数价格。",
            })
          ) : benchmarkText === null ? (
            t({
              en: "Counts from the close before the team's first session",
              zh: "从团队第一次工作前一个收盘日开始计算",
            })
          ) : (
            <>
              {benchmarkText}
              {benchmarkStill === null ? null : (
                <>
                  <br />
                  {benchmarkStill}
                </>
              )}
            </>
          )
        }
      />
      <Stat
        label={t({ en: "Cash", zh: "现金" })}
        value={shown === null ? "—" : formatMoney(shown.cash)}
        detail={
          shown === null
            ? undefined
            : t({ en: "{pct} of the fund", zh: "占基金 {pct}" }).replace(
                "{pct}",
                formatPercent(shown.cashWeightPct),
              )
        }
      />
    </StatGroup>
  );
}
