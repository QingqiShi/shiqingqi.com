"use client";

import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import type { ReactNode } from "react";

/** The first `count` stocks of a long list, and the others behind a press. */
export function FirstRows<Stock>({
  stocks,
  count,
  children,
}: {
  stocks: readonly Stock[];
  count: number;
  /** Draws a run of them: the first ones, or the rest. */
  children: (some: readonly Stock[], isRest: boolean) => ReactNode;
}) {
  const rest = stocks.slice(count);
  return (
    <>
      {children(stocks.slice(0, count), false)}
      {rest.length === 0 ? null : (
        <Disclosure
          summary={t({ en: "{n} more", zh: "其余 {n} 只" }).replace(
            "{n}",
            String(rest.length),
          )}
        >
          {children(rest, true)}
        </Disclosure>
      )}
    </>
  );
}
