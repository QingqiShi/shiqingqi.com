"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { HistoryPoint } from "../views/load-fund-state.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { NavKey } from "./nav-key.tsx";
import { NavPlot } from "./nav-plot.tsx";

const styles = stylex.create({
  figure: {
    margin: 0,
    minInlineSize: 0,
  },
});

/** The fund's value at each close against the benchmark, which starts at the same value. */
export function NavChart({ points }: { points: readonly HistoryPoint[] }) {
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const shown = points[active ?? points.length - 1];
  return (
    <figure css={[stack.tight, styles.figure]}>
      <div css={stack.text} aria-live="polite">
        <Text as="p" look="caption" tone="muted">
          {displayDate(shown.date, locale, "weekday")}
        </Text>
        <NavKey
          fund={formatMoney(shown.nav)}
          benchmark={formatMoney(shown.benchmark)}
        />
      </div>
      <NavPlot points={points} active={active} onActive={setActive} />
      <Text as="figcaption" look="caption" tone="muted">
        {t({
          en: "Benchmark: the S&P 500, in USD. Percent since the start.",
          zh: "基准：标普 500（美元）。纵轴为起步以来的百分比。",
        })}
      </Text>
    </figure>
  );
}
