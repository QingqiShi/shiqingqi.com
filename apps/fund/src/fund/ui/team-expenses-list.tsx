"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import {
  largestFirst,
  totalExpenses,
} from "../team-expenses/total-expenses.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { DeskView } from "../views/load-desk.ts";
import { formatMoney } from "./format-money.ts";
import { useAgentName } from "./use-agent-name.ts";

/** Each agent's expenses in every team session and in the latest one, highest overall first, with the totals. */
export function TeamExpensesList({
  expenses,
  agentNames,
}: {
  expenses: DeskView["teamExpenses"];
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
      <List aria-label={t({ en: "Team expenses", zh: "团队费用" })}>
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
