"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { exchangeDate } from "../market/exchange-date.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { HistoryPoint } from "../views/load-fund-state.ts";
import type { LiveValuation } from "../views/load-live-valuation.ts";
import { formatMoney } from "./format-money.ts";
import {
  useBasisLabel,
  useCloseLabel,
  useLiveValuation,
} from "./live-prices.tsx";
import { NavKey } from "./nav-key.tsx";
import { NavPlot, usePointLabel, type ChartPoint } from "./nav-plot.tsx";
import { useNotComparableText } from "./use-not-comparable-text.ts";

const styles = stylex.create({
  figure: {
    margin: 0,
    minInlineSize: 0,
  },
});

/** The fund at the latest prices, as the point for now; null until the latest prices come. */
function livePoint(live: LiveValuation | null): ChartPoint | null {
  if (live?.returnPct == null) return null;
  return {
    date: exchangeDate(new Date(live.at), MARKET_TIME_ZONE),
    nav: live.nav,
    teamExpenses: live.teamExpenses,
    benchmark: live.benchmark,
    returnPct: live.returnPct,
    benchmarkPct: live.benchmarkPct,
    now: true,
  };
}

/** The fund's value at each close against the benchmark's shadow account, which buys the S&P 500 with the same money: the fund's value at its start, then each deposit. The last point is the fund now, as the headline values it: at the latest prices once `LivePrices` has them, at the closes of `close` until then. */
export function NavChart({
  points: history,
  comparable,
  close,
}: {
  points: readonly HistoryPoint[];
  comparable: boolean;
  /** The date of the closes that value the fund now (`navClose`); null when it holds no stock. */
  close: string | null;
}) {
  const [active, setActive] = useState<number | null>(null);
  const notComparable = useNotComparableText();
  const live = useLiveValuation();
  const basis = useBasisLabel();
  const closeLabel = useCloseLabel();
  const pointLabel = usePointLabel();
  const latest = livePoint(live);
  const points =
    latest === null
      ? history
      : [...history.filter((point) => !point.now), latest];
  const shown = points[active ?? points.length - 1];
  const label = !shown.now
    ? closeLabel(shown.date)
    : latest === null
      ? pointLabel(shown, "day", close)
      : basis(close);
  return (
    <figure css={[stack.tight, styles.figure]}>
      <div css={stack.text} aria-live="polite">
        <Text as="p" look="caption" tone="muted">
          {label}
        </Text>
        <NavKey
          fund={formatMoney(netOfExpenses(shown.nav, shown.teamExpenses))}
          benchmark={
            shown.benchmark === null ? "—" : formatMoney(shown.benchmark)
          }
        />
      </div>
      <NavPlot points={points} active={active} onActive={setActive} />
      <Text as="figcaption" look="caption" tone="muted">
        {t({
          en: "Fund: the account's value at each close less the team's expenses up to that day, and last, its value now, as in the fund value above.",
          zh: "基金：每个收盘日的账户价值减去截至当天的团队费用；最后一点是现在的价值，与上方的基金净值相同。",
        })}{" "}
        {comparable
          ? t({
              en: "Benchmark: the S&P 500, bought with the fund's value at the close before its start, and with each later deposit on the day it came in, in USD. Percent of the money put in.",
              zh: "基准：以基金起步前一个收盘日的价值买入标普 500，之后每笔资金到账时以同样金额加买（美元）。纵轴为相对投入资金的百分比。",
            })
          : notComparable}
      </Text>
    </figure>
  );
}
