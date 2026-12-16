"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Card } from "@tuja/ui/components/card";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { useState } from "react";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import type { HistoryPoint } from "../views/load-fund-state.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import {
  useBasisLabel,
  useBenchmarkStill,
  useLiveValuation,
} from "./live-prices.tsx";
import { NavKey } from "./nav-key.tsx";
import { NavPlot, usePointLabel } from "./nav-plot.tsx";
import { toneOf } from "./tone-of.ts";
import { useChartPoints } from "./use-chart-points.ts";
import { useNetValueSum } from "./use-net-value-sum.ts";
import { useNotComparableText } from "./use-not-comparable-text.ts";

export interface HeroFund {
  nav: number;
  teamExpenses: number;
  cash: number;
  cashWeightPct: number;
  returnPct: number | null;
  benchmarkReturnPct: number | null;
  /** False when a deposit has no benchmark shares recorded (`shadowAccount`). */
  benchmarkComparable: boolean;
  /** The date of the closes that value it; null when it holds no stock. */
  close: string | null;
  /** The fund's start (`FundStart`); null before it, when the hero shows the account with no return. */
  startedOn: string | null;
  points: readonly HistoryPoint[];
}

/**
 * The fund at a glance: its value, its return, and its line against the
 * S&P 500. The figures use the closes until `LivePrices` has the latest
 * prices. The line runs through the closes and ends at the figures, as the
 * Portfolio's chart does. While the user reads one day of the line, the
 * figures are that day's. `fund` is null while the fund has no cash.
 */
export function FundHero({ fund }: { fund: HeroFund | null }) {
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const notComparable = useNotComparableText();
  const live = useLiveValuation();
  const basis = useBasisLabel();
  const benchmarkStill = useBenchmarkStill();
  const netValueSum = useNetValueSum();
  const pointLabel = usePointLabel();
  const { points, live: livePoint } = useChartPoints(fund?.points ?? []);
  if (fund === null) {
    return (
      <Card>
        <Text as="p" tone="muted">
          {t({ en: "The fund has no cash yet.", zh: "基金还没有资金。" })}
        </Text>
      </Card>
    );
  }
  const read =
    active === null || points[active] === livePoint
      ? undefined
      : points[active];
  const now =
    live === null
      ? fund
      : {
          nav: live.nav,
          teamExpenses: live.teamExpenses,
          cash: live.cash,
          cashWeightPct: live.cashWeightPct,
          returnPct: live.returnPct,
          benchmarkReturnPct: live.benchmarkPct,
        };
  const shown =
    read === undefined
      ? now
      : { ...read, benchmarkReturnPct: read.benchmarkPct };
  const sum = netValueSum(shown.nav, shown.teamExpenses);
  const percent = (value: number | null) =>
    value === null ? "—" : formatPercent(value, { signed: true });
  const { startedOn } = fund;
  const when =
    read !== undefined
      ? pointLabel(read, "weekday", fund.close)
      : (basis(fund.close) ??
        (startedOn === null
          ? null
          : t({ en: "Since {date}", zh: "{date} 起" }).replace(
              "{date}",
              displayDate(startedOn, locale, "dayYear"),
            )));
  const still =
    read === undefined && benchmarkStill !== null ? (
      <Text as="p" look="caption" tone="muted" measure="none">
        {benchmarkStill}
      </Text>
    ) : null;
  return (
    <Card>
      <div css={stack.item}>
        <div css={stack.text} aria-live="polite">
          <div css={cluster.item}>
            <span css={[typeRole.h1, typeModifier.numeric]}>
              {formatMoney(netOfExpenses(shown.nav, shown.teamExpenses))}
            </span>
            {startedOn === null ? null : (
              <Text
                look="body"
                weight="semibold"
                numeric
                tone={
                  shown.returnPct === null
                    ? "muted"
                    : toneOf(shown.returnPct, 1)
                }
              >
                {percent(shown.returnPct)}
              </Text>
            )}
          </div>
          <Text as="p" look="caption" tone="muted" numeric measure="none">
            {when}
            {`${when === null ? "" : " · "}${t({
              en: "Cash {usd} ({pct})",
              zh: "现金 {usd}（{pct}）",
            })
              .replace("{usd}", formatMoney(shown.cash))
              .replace("{pct}", formatPercent(shown.cashWeightPct))}`}
          </Text>
          {sum === null ? null : (
            <Text as="p" look="caption" tone="muted" numeric measure="none">
              {sum}
            </Text>
          )}
        </div>
        {startedOn === null ? (
          <Text as="p" look="bodySmall" tone="muted" measure="none">
            {t({
              en: "The fund starts at the team's first session. Its return and its line against the S&P 500 count from the close before that session.",
              zh: "基金从团队的第一次工作起步。收益和与标普 500 对比的走势线，从那次工作前一个收盘日算起。",
            })}
          </Text>
        ) : fund.points.length < 2 ? (
          <>
            {still}
            <Text as="p" look="bodySmall" tone="muted" measure="none">
              {t({
                en: "The line starts after the fund's second close.",
                zh: "基金有两个收盘价之后，走势线就会出现。",
              })}
            </Text>
          </>
        ) : (
          <>
            <NavPlot points={points} active={active} onActive={setActive} />
            <div aria-live="polite">
              <NavKey
                fund={percent(shown.returnPct)}
                benchmark={percent(shown.benchmarkReturnPct)}
              />
            </div>
            {still}
            {fund.benchmarkComparable ? null : (
              <Text as="p" look="caption" tone="muted" measure="none">
                {notComparable}
              </Text>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
