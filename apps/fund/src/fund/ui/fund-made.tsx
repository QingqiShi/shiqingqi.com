"use client";

import { t } from "@tuja/i18n";
import type { ReactNode } from "react";
import { moneyFlow, type MoneyFlowBook } from "../scoreboard/money-flow.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { formatMoney } from "./format-money.ts";
import { formatReturn } from "./format-percent.ts";
import { LeadFigure } from "./lead-figure.tsx";
import { toneOf } from "./tone-of.ts";
import { useFundNow, type FundNowFigures } from "./use-fund-now.ts";

/** What the fund has made or lost since its start, at the closes until `LivePrices` has the latest prices. */
export function FundMade({
  fund,
  book,
}: {
  fund: FundNowFigures;
  book: MoneyFlowBook;
}) {
  const { nav, teamExpenses, returnPct } = useFundNow(fund);
  const { made } = moneyFlow({ ...book, nav, teamExpenses });
  const tone = toneOf(made, 2);
  const texts = {
    success: t({ en: "Made since the start", zh: "起步以来赚的" }),
    destructive: t({ en: "Lost since the start", zh: "起步以来亏的" }),
    default: t({
      en: "Neither made nor lost since the start",
      zh: "起步以来不赚不亏",
    }),
  };
  const rate = t({ en: ", a return of {pct}", zh: "，合 {pct}" });
  return (
    <LeadFigure figure={formatMoney(made, { signed: true })} tone={tone}>
      {texts[tone]}
      {tone === "default" || returnPct === null
        ? null
        : rate.replace("{pct}", formatReturn(returnPct))}
    </LeadFigure>
  );
}

/** What the fund is worth, over a line about it. */
export function FundValue({
  fund,
  children,
}: {
  fund: FundNowFigures;
  children: ReactNode;
}) {
  const { nav, teamExpenses } = useFundNow(fund);
  return (
    <LeadFigure figure={formatMoney(netOfExpenses(nav, teamExpenses))}>
      {children}
    </LeadFigure>
  );
}
