import { Text } from "@tuja/ui/components/text";
import { formatPercent } from "./format-percent.ts";
import { toneOf } from "./tone-of.ts";

/** A return with its sign, green or red; a dash when it is not known. */
export function SignedPercent({ value }: { value: number | null }) {
  if (value === null) return "—";
  return (
    <Text
      as="span"
      look="body"
      weight="semibold"
      numeric
      wrap="nowrap"
      tone={toneOf(value, 1)}
    >
      {formatPercent(value, { signed: true })}
    </Text>
  );
}
