"use client";

import { Text } from "@tuja/ui/components/text";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { toneOf } from "./tone-of.ts";

/** A profit or a loss with its sign, green or red, and its percentage when given. */
export function SignedMoney({
  amount,
  pct,
  look = "bodySmall",
}: {
  amount: number;
  pct?: number;
  look?: "body" | "bodySmall" | "caption";
}) {
  const tone = toneOf(amount, 2);
  // When the amount is coloured but its percentage would round to 0.0%, show two digits.
  const pctDigits =
    pct !== undefined && tone !== "default" && toneOf(pct, 1) === "default"
      ? 2
      : 1;
  return (
    <Text
      as="span"
      look={look}
      numeric
      wrap="nowrap"
      tone={tone === "default" ? "muted" : tone}
    >
      {formatMoney(amount, { signed: true })}
      {pct === undefined
        ? null
        : ` (${formatPercent(pct, { signed: true, digits: pctDigits })})`}
    </Text>
  );
}
