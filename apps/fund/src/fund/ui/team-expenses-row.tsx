"use client";

import { t } from "@tuja/i18n";
import { ListRow } from "@tuja/ui/components/list-row";
import type { Standing } from "../scoreboard/load-scoreboard.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";

/** What the team cost the fund in the last 30 days and this month. */
export function TeamExpensesRow({
  spending,
}: {
  spending: Standing["spending"];
}) {
  const toCover = spending.yearlyReturnToCoverPct;
  return (
    <ListRow
      wrap
      value={formatMoney(spending.last30DaysUsd)}
      valueDetail={t({ en: "This month {usd}", zh: "本月 {usd}" }).replace(
        "{usd}",
        formatMoney(spending.thisMonthUsd),
      )}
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
  );
}
