import { t } from "@tuja/i18n";
import type { SupportedLocale } from "@tuja/i18n/types";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { navClose } from "../ledger/nav-close.ts";
import type { FundState } from "../views/load-fund-state.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { toneOf } from "./tone-of.ts";

/** The fund at a glance: its value, its return against the S&P 500 and its cash, in USD. */
export function FundHeadline({
  state,
  locale,
}: {
  state: FundState;
  locale: SupportedLocale;
}) {
  const {
    portfolio,
    deposit,
    returnPct,
    benchmarkReturnPct,
    benchmarkComparable,
  } = state;
  const close = navClose(portfolio.positions);
  const benchmarkText =
    benchmarkReturnPct === null
      ? null
      : t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" }).replace(
          "{pct}",
          formatPercent(benchmarkReturnPct, { signed: true }),
        );

  return (
    <StatGroup>
      <Stat
        label={t({ en: "Fund value", zh: "基金净值" })}
        value={deposit === null ? "—" : formatMoney(portfolio.nav)}
        detail={
          deposit === null ? (
            t({ en: "The fund has no cash yet.", zh: "基金还没有资金。" })
          ) : (
            <>
              {close !== null && (
                <>
                  {t({
                    en: "At the close of {date}",
                    zh: "按 {date} 收盘价",
                  }).replace("{date}", displayDate(close, locale, "day"))}
                  <br />
                </>
              )}
              {t({ en: "Started {date}", zh: "{date} 起步" }).replace(
                "{date}",
                displayDate(deposit.date, locale, "dayYear"),
              )}
            </>
          )
        }
      />
      <Stat
        label={t({ en: "Return since start", zh: "起步以来收益" })}
        value={
          returnPct === null ? "—" : formatPercent(returnPct, { signed: true })
        }
        intent={returnPct === null ? "default" : toneOf(returnPct, 1)}
        detail={
          deposit !== null && !benchmarkComparable
            ? t({
                en: "The S&P 500 cannot be compared: a deposit was recorded without the index's price at that moment.",
                zh: "无法与标普 500 对比：有一笔入金没有记下当时的指数价格。",
              })
            : (benchmarkText ??
              t({
                en: "Counts from the first deposit",
                zh: "从首笔入金开始计算",
              }))
        }
      />
      <Stat
        label={t({ en: "Cash", zh: "现金" })}
        value={deposit === null ? "—" : formatMoney(portfolio.cash)}
        detail={
          deposit === null
            ? undefined
            : t({ en: "{pct} of the fund", zh: "占基金 {pct}" }).replace(
                "{pct}",
                formatPercent(portfolio.cashWeightPct),
              )
        }
      />
    </StatGroup>
  );
}
