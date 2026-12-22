import { Text } from "@tuja/ui/components/text";
import { formatMoney } from "./format-money.ts";
import { toneOf } from "./tone-of.ts";

/** A profit or a loss with its sign, green or red. */
export function SignedMoney({ amount }: { amount: number }) {
  const tone = toneOf(amount, 2);
  return (
    <Text
      as="span"
      look="body"
      numeric
      wrap="nowrap"
      tone={tone === "default" ? "muted" : tone}
    >
      {formatMoney(amount, { signed: true })}
    </Text>
  );
}
