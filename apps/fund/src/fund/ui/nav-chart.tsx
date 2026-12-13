"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import type { HistoryPoint } from "../views/load-fund-state.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { NavKey } from "./nav-key.tsx";
import { NavPlot } from "./nav-plot.tsx";
import { useNotComparableText } from "./use-not-comparable-text.ts";

const styles = stylex.create({
  figure: {
    margin: 0,
    minInlineSize: 0,
  },
});

/** The fund's value at each close against the benchmark's shadow account, which buys the S&P 500 with the same money: the fund's value at its start, then each deposit. */
export function NavChart({
  points,
  comparable,
}: {
  points: readonly HistoryPoint[];
  comparable: boolean;
}) {
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const notComparable = useNotComparableText();
  const shown = points[active ?? points.length - 1];
  return (
    <figure css={[stack.tight, styles.figure]}>
      <div css={stack.text} aria-live="polite">
        <Text as="p" look="caption" tone="muted">
          {displayDate(shown.date, locale, "weekday")}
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
          en: "Fund: the account's value less the team's expenses up to each day.",
          zh: "基金：账户价值减去截至当天的团队费用。",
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
