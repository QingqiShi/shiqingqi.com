"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { Standing } from "../scoreboard/load-scoreboard.ts";
import {
  largestFirst,
  totalExpenses,
} from "../team-expenses/total-expenses.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { ExpensesByAgent } from "../views/load-expenses-by-agent.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { useAgentName } from "./use-agent-name.ts";

/** Each agent's expenses in every team session and in the latest one, highest overall first, with the totals. */
function TeamExpensesList({
  expenses,
  agentNames,
}: {
  expenses: ExpensesByAgent;
  agentNames: AgentNames;
}) {
  const nameOf = useAgentName(agentNames);
  const { latestTeamSession: latest, toDate } = expenses;
  const agents = largestFirst(toDate);
  const latestText = t({
    en: "Latest session {usd}",
    zh: "最近一次 {usd}",
  });
  return (
    <div css={stack.item}>
      <Text as="p" look="bodySmall" tone="muted">
        {t({
          en: "What each agent's model usage has cost, at list price, and under it what the latest session cost. Expenses are charged when the team stops work. Those from the fund's start, the current team's first session, lower the fund's value and return, not its cash. The list also keeps the earlier ones, which lower neither.",
          zh: "各 agent 的模型用量费用，按标价计算，下方是最近一次的费用。团队收工时记账。从基金起步（当前团队的第一次工作）起的费用降低基金的净值和收益，不动现金。列表也保留之前的费用，它们不计入净值和收益。",
        })}
      </Text>
      <List
        form="plain"
        aria-label={t({ en: "Team expenses", zh: "团队费用" })}
      >
        {[
          ...agents.map((agentId) => ({
            key: agentId,
            name: nameOf(agentId),
            toDate: toDate[agentId],
            latest: latest[agentId] ?? 0,
          })),
          {
            key: "",
            name: t({ en: "Total", zh: "合计" }),
            toDate: totalExpenses(toDate),
            latest: totalExpenses(latest),
          },
        ].map((row) => (
          <ListRow
            key={row.key}
            value={formatMoney(row.toDate)}
            valueDetail={latestText.replace("{usd}", formatMoney(row.latest))}
          >
            {row.name}
          </ListRow>
        ))}
      </List>
    </div>
  );
}

/** A row with what the team cost in the last 30 days and this month; a press shows each agent's expenses, in a sheet. */
export function TeamExpensesRow({
  spending,
  expenses,
  agentNames,
}: {
  spending: Standing["spending"];
  expenses: ExpensesByAgent;
  agentNames: AgentNames;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const toCover = spending.yearlyReturnToCoverPct;
  return (
    <>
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
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t({ en: "The team's cost in 30 days", zh: "团队 30 天花费" })}
      </ListRow>
      <Sheet
        isOpen={isOpen}
        onClose={() => {
          setIsOpen(false);
        }}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={t({ en: "Team expenses", zh: "团队费用" })}
      >
        <TeamExpensesList expenses={expenses} agentNames={agentNames} />
      </Sheet>
    </>
  );
}
