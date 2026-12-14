"use client";

import { LockSimpleIcon } from "@phosphor-icons/react/dist/ssr/LockSimple";
import { LockSimpleOpenIcon } from "@phosphor-icons/react/dist/ssr/LockSimpleOpen";
import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import type { SellableShares } from "../views/load-portfolio.ts";
import { useDisplayDate } from "./today.tsx";

/** When a position's shares can be sold, given the minimum holding period: one badge when they all share a date, else one for each date with its number of shares. */
export function SellableBadges({
  sellable,
}: {
  sellable: readonly SellableShares[];
}) {
  const displayDate = useDisplayDate();
  const whole = sellable.length === 1;
  const canBeSold = whole
    ? t({ en: "Can be sold", zh: "可卖出" })
    : t({ en: "{n} can be sold", zh: "{n} 股可卖" });
  const sellableFrom = whole
    ? t({ en: "Sellable from {date}", zh: "{date} 起可卖" })
    : t({ en: "{n} sellable from {date}", zh: "{n} 股 {date} 起可卖" });
  return sellable.map(({ quantity, from }) => {
    const shares = quantity.toLocaleString("en-GB");
    if (from === null) {
      return (
        <Badge
          key="now"
          size="sm"
          intent="success"
          icon={<LockSimpleOpenIcon weight="bold" />}
        >
          {canBeSold.replace("{n}", shares)}
        </Badge>
      );
    }
    return (
      <Badge
        key={from}
        size="sm"
        intent="neutral"
        icon={<LockSimpleIcon weight="bold" />}
      >
        {sellableFrom
          .replace("{n}", shares)
          .replace("{date}", displayDate(from))}
      </Badge>
    );
  });
}
