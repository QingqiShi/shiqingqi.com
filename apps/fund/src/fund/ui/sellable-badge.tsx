"use client";

import { LockSimpleIcon } from "@phosphor-icons/react/dist/ssr/LockSimple";
import { LockSimpleOpenIcon } from "@phosphor-icons/react/dist/ssr/LockSimpleOpen";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { displayDate } from "./display-date.ts";

/** Whether a position's shares may be sold yet, under the minimum holding period. */
export function SellableBadge({
  quantity,
  sellableQuantity,
  nextSellableOn,
  lastSellableOn,
}: {
  quantity: number;
  sellableQuantity: number;
  nextSellableOn: string | null;
  lastSellableOn: string | null;
}) {
  const locale = useLocale();
  if (sellableQuantity >= quantity || nextSellableOn === null) {
    return (
      <Badge
        size="sm"
        intent="success"
        icon={<LockSimpleOpenIcon weight="bold" />}
      >
        {t({ en: "Can be sold", zh: "可卖出" })}
      </Badge>
    );
  }
  if (sellableQuantity === 0) {
    return (
      <Badge size="sm" intent="neutral" icon={<LockSimpleIcon weight="bold" />}>
        {t({ en: "Sellable from {date}", zh: "{date} 起可卖" }).replace(
          "{date}",
          displayDate(lastSellableOn ?? nextSellableOn, locale),
        )}
      </Badge>
    );
  }
  return (
    <Badge size="sm" intent="neutral" icon={<LockSimpleIcon weight="bold" />}>
      {t({
        en: "{n} can be sold, more from {date}",
        zh: "{n} 股可卖，其余 {date} 起",
      })
        .replace("{n}", sellableQuantity.toLocaleString("en-GB"))
        .replace("{date}", displayDate(nextSellableOn, locale))}
    </Badge>
  );
}
