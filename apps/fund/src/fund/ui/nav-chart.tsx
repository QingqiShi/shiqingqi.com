"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { formatMoney } from "./format-money.ts";
import { useBasisLabel, useCloseLabel } from "./live-prices.tsx";
import { NavKey } from "./nav-key.tsx";
import { NavPlot, usePointLabel, type ChartPoint } from "./nav-plot.tsx";
import { useChartPoints } from "./use-chart-points.ts";
import { useNotComparableText } from "./use-not-comparable-text.ts";

const styles = stylex.create({
  figure: {
    margin: 0,
    minInlineSize: 0,
  },
});

/** The fund's value at each close against the benchmark's shadow account, which buys the S&P 500 with the same money: the fund's value at its start, then each deposit. The last point is the fund now, as the figures above it do: at the latest prices once `LivePrices` has them, at the closes of `close` until then. */
export function NavChart({
  points: history,
  close,
}: {
  points: readonly ChartPoint[];
  /** The date of the closes that value the fund now (`navClose`); null when it holds no stock. */
  close: string | null;
}) {
  const [active, setActive] = useState<number | null>(null);
  const { points, live } = useChartPoints(history);
  const basis = useBasisLabel();
  const closeLabel = useCloseLabel();
  const pointLabel = usePointLabel();
  const shown = points[active ?? points.length - 1];
  const label = !shown.now
    ? closeLabel(shown.date)
    : live === null
      ? pointLabel(shown, "day", close)
      : basis(close);
  return (
    <figure css={[stack.tight, styles.figure]}>
      <div css={stack.text}>
        <Text as="p" look="caption" tone="muted">
          {label}
        </Text>
        <NavKey
          values={
            active === null
              ? null
              : {
                  fund: formatMoney(
                    netOfExpenses(shown.nav, shown.teamExpenses),
                  ),
                  benchmark:
                    shown.benchmark === null
                      ? "—"
                      : formatMoney(shown.benchmark),
                }
          }
        />
      </div>
      <NavPlot points={points} active={active} onActive={setActive} />
    </figure>
  );
}

/** How the lines of the chart and the fund's value are worked out. */
export function NavChartNotes({ comparable }: { comparable: boolean }) {
  const notComparable = useNotComparableText();
  return (
    <div css={stack.item}>
      <Text as="p" look="bodySmall" tone="muted">
        {t({
          en: "Fund: the account's value at each close less the team's expenses up to that day. The last point is its value now, the same as the figure above.",
          zh: "基金：每个收盘日的账户价值减去截至当天的团队费用。最后一点是现在的价值，与上方的数字相同。",
        })}
      </Text>
      <Text as="p" look="bodySmall" tone="muted">
        {comparable
          ? t({
              en: "S&P 500: the same money in the index, bought with the fund's value at the close before its start, and with each later deposit on the day it came in. Percent of the money put in.",
              zh: "标普 500：同样的钱买指数。以基金起步前一个收盘日的价值买入，之后每笔资金到账时以同样金额加买。纵轴为相对投入资金的百分比。",
            })
          : notComparable}
      </Text>
    </div>
  );
}
