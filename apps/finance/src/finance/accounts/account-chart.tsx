"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { ChartRangeChips } from "../charts/chart-range-chips.tsx";
import { TimeSeriesChart } from "../charts/time-series-chart.tsx";
import { displayDay } from "../domain/dates/display-day.ts";
import { formatMoney } from "../domain/money/format-money.ts";
import { useReplica } from "../replica/use-replica.ts";
import { useAccountDisplayName } from "../store/use-account-display-name.ts";
import type { AccountRow } from "../sync/row-schemas.ts";
import { selectAccountChart } from "./select-account-chart.ts";
import { useStoredRange } from "./use-stored-range.ts";

/** The chart's height in pixels, axis included. It is short so that the Ledger comes into view sooner. */
export const CHART_HEIGHT = 150;

interface AccountChartProps {
  account: AccountRow;
  today: string;
}

/** One account's balance over the picked range, in its own currency, with the range picker above it. */
export function AccountChart({ account, today }: AccountChartProps) {
  const locale = useLocale();
  const accountName = useAccountDisplayName();
  const [range, setRange] = useStoredRange("finance:account-range", "1Y");
  const series = useReplica((snapshot) =>
    selectAccountChart(snapshot, account.id, range, today),
  );
  const start = series.days.length > 0 ? series.days[0] : today;
  return (
    <section aria-label={t({ en: "Balance history", zh: "余额走势" })}>
      <TimeSeriesChart
        series={series}
        label={`${accountName(account)} · ${t({ en: "Balance", zh: "余额" })}`}
        description={t({
          en: "The account's balance at the end of each day in the range.",
          zh: "所选时间范围内该账户每天结束时的余额。",
        })}
        formatValue={(minor) => formatMoney(minor, account.currency, locale)}
        currency={account.currency}
        restReadout={`${displayDay(start, locale, "dayYear")} – ${displayDay(today, locale, "dayYear")}`}
        height={CHART_HEIGHT}
        bleeds={false}
        accessory={<ChartRangeChips value={range} onChange={setRange} />}
      />
    </section>
  );
}
