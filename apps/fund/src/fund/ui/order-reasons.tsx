"use client";

import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";

/** What the team wrote about an order, each text one tap away. */
export function OrderReasons({
  order,
}: {
  order: {
    rationale: string;
    signoffNote: string | null;
    unfilledPlan: string;
  };
}) {
  return (
    <div>
      <Disclosure summary={t({ en: "Why this order", zh: "为什么下这笔单" })}>
        <TeamMarkdown keepLines>{order.rationale}</TeamMarkdown>
      </Disclosure>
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
