"use client";

import { t } from "@tuja/i18n";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { Text } from "@tuja/ui/components/text";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { useBenchmarkStill } from "./live-prices.tsx";
import { toneOf } from "./tone-of.ts";
import { useFundNow, type FundNowFigures } from "./use-fund-now.ts";

/** The fund's value, its return and the S&P 500's, at the closes until `LivePrices` has the latest prices. */
export function FundFigures({ fund }: { fund: FundNowFigures }) {
  const shown = useFundNow(fund);
  return (
    <StatGroup look="plain" columns="content">
      <Stat
        label={t({ en: "Value", zh: "净值" })}
        value={formatMoney(netOfExpenses(shown.nav, shown.teamExpenses))}
      />
      {shown.returnPct === null ? null : (
        <Stat
          label={t({ en: "Fund", zh: "基金" })}
          value={formatPercent(shown.returnPct, { signed: true })}
          intent={toneOf(shown.returnPct, 1)}
        />
      )}
      {shown.benchmarkPct === null ? null : (
        <Stat
          label={t({ en: "S&P 500", zh: "标普 500" })}
          value={formatPercent(shown.benchmarkPct, { signed: true })}
        />
      )}
    </StatGroup>
  );
}

/** How the fund's value follows from the account and the team's expenses, and why the S&P 500 may lag. Nothing when there is nothing to say. */
export function FundFiguresNote({ fund }: { fund: FundNowFigures }) {
  const benchmarkStill = useBenchmarkStill();
  const { nav, teamExpenses } = useFundNow(fund);
  const sum = t({
    en: "Value: the account's {account} less the team's expenses of {expenses}.",
    zh: "净值：账户 {account} 减去团队费用 {expenses}。",
  });
  return (
    <>
      {teamExpenses > 0 ? (
        <Text as="p" look="bodySmall" tone="muted" numeric>
          {sum
            .replace("{account}", formatMoney(nav))
            .replace("{expenses}", formatMoney(teamExpenses))}
        </Text>
      ) : null}
      {benchmarkStill === null ? null : (
        <Text as="p" look="bodySmall" tone="muted">
          {benchmarkStill}
        </Text>
      )}
    </>
  );
}
