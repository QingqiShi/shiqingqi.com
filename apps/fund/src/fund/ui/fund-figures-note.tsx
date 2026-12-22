"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { formatMoney } from "./format-money.ts";
import { useBenchmarkStill } from "./live-prices.tsx";
import { useFundNow, type FundNowFigures } from "./use-fund-now.ts";

/** What the price moves count, how the fund's value follows from the account and the team's expenses, and why the S&P 500 may lag. */
export function FundFiguresNote({ fund }: { fund: FundNowFigures }) {
  const benchmarkStill = useBenchmarkStill();
  const { nav, teamExpenses } = useFundNow(fund);
  const sum = t({
    en: "Value now: the account's {account} less the team's expenses of {expenses}.",
    zh: "现在的净值：账户 {account} 减去团队费用 {expenses}。",
  });
  return (
    <>
      <Text as="p" look="bodySmall" tone="muted">
        {t({
          en: "Price moves: what the stocks gained or lost from the start on, those already sold included, before commissions. What the fund held at the start counts from its value then.",
          zh: "持仓涨跌：从起步算起，股票涨跌带来的钱，已经卖出的也算，还没扣手续费。起步时已有的股票，从当时的价值算起。",
        })}
      </Text>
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
