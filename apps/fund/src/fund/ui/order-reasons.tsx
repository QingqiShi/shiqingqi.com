"use client";

import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { MarkdownText } from "./markdown-text.tsx";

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
        <MarkdownText keepLines>{order.rationale}</MarkdownText>
      </Disclosure>
      {order.signoffNote === null || order.signoffNote.trim() === "" ? null : (
        <Disclosure
          summary={t({ en: "The risk officer's note", zh: "风控签字意见" })}
        >
          <MarkdownText keepLines>{order.signoffNote}</MarkdownText>
        </Disclosure>
      )}
      <Disclosure
        summary={t({ en: "If it does not fill", zh: "没成交怎么办" })}
      >
        <MarkdownText keepLines>{order.unfilledPlan}</MarkdownText>
      </Disclosure>
    </div>
  );
}
