"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Text } from "@tuja/ui/components/text";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import type { FillFormOrder } from "../views/fill-form-order.ts";
import { displayDate } from "./display-date.ts";
import { EditButton } from "./edit-button.tsx";

/** That an order is recorded as not filled through a date, with the owner's way to record a fill on one of those days. */
export function NoFillNote({
  checkedThrough,
  lateFill,
}: {
  checkedThrough: string;
  lateFill: FillFormOrder | null;
}) {
  const locale = useLocale();
  return (
    <div css={cluster.tight}>
      <Text as="p" look="caption" tone="muted" measure="none">
        {t({
          en: "Recorded as not filled through {date}.",
          zh: "截至 {date} 已记为未成交。",
        }).replace("{date}", displayDate(checkedThrough, locale, "weekday"))}
      </Text>
      {lateFill === null ? null : (
        <EditButton edit={{ kind: "lateFill", order: lateFill }} />
      )}
    </div>
  );
}
