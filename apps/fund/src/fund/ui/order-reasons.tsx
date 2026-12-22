"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { stockPagePath } from "./stock-page-path.ts";

/** Why the team placed an order, one tap away: the stock's case, where there is one, with the order's own words where it has them: a sell's reason, or the rationale of an order from before the cases held the reasons. */
export function OrderReasons({
  order,
}: {
  order: {
    symbol: string;
    side: "buy" | "sell";
    rationale: string | null;
    hasCase: boolean;
    signoffNote: string | null;
    unfilledPlan: string;
  };
}) {
  const locale = useLocale();
  const why = t({ en: "Why this order", zh: "为什么下这笔单" });
  const caseOf = t({
    en: "What we think of {symbol}",
    zh: "怎么看 {symbol}",
  }).replace("{symbol}", order.symbol);
  const caseOnly = order.rationale !== null || order.side === "sell";
  const caseLink = order.hasCase ? (
    <List form="plain">
      <ListRow
        wrap
        linkComponent={RouterLink}
        href={getLocalePath(stockPagePath(order.symbol), locale)}
        detail={caseOnly ? undefined : caseOf}
      >
        {caseOnly ? caseOf : why}
      </ListRow>
    </List>
  ) : null;
  return (
    <div>
      {order.rationale === null ? (
        caseLink
      ) : (
        <Disclosure summary={why}>
          <TeamMarkdown keepLines>{order.rationale}</TeamMarkdown>
          {caseLink}
        </Disclosure>
      )}
      {order.signoffNote === null || order.signoffNote.trim() === "" ? null : (
        <Disclosure
          summary={t({ en: "The risk officer's note", zh: "风控签字意见" })}
        >
          <TeamMarkdown keepLines>{order.signoffNote}</TeamMarkdown>
        </Disclosure>
      )}
      <Disclosure
        summary={t({ en: "If it does not fill", zh: "没成交怎么办" })}
      >
        <TeamMarkdown keepLines>{order.unfilledPlan}</TeamMarkdown>
      </Disclosure>
    </div>
  );
}
