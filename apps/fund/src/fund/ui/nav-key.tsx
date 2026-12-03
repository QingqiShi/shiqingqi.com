"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { cluster, row } from "@tuja/ui/primitives/stack.stylex";
import { space } from "@tuja/ui/tokens.stylex";

const styles = stylex.create({
  key: {
    display: "inline-block",
    inlineSize: space._3,
    blockSize: "2px",
    flexShrink: 0,
  },
  fund: { backgroundColor: color.primary },
  benchmark: {
    backgroundImage: `linear-gradient(to right, ${color.mutedForeground} 50%, transparent 50%)`,
    backgroundSize: "8px 2px",
  },
});

/** Which line of the chart is which, each with its figure. */
export function NavKey({
  fund,
  benchmark,
}: {
  fund: string;
  benchmark: string;
}) {
  return (
    <div css={cluster.item}>
      <span css={row.tight}>
        <span aria-hidden css={[styles.key, styles.fund]} />
        <Text as="span" look="bodySmall" tone="muted">
          {t({ en: "Fund", zh: "基金" })}
        </Text>
        <Text as="span" look="bodySmall" weight="semibold" numeric>
          {fund}
        </Text>
      </span>
      <span css={row.tight}>
        <span aria-hidden css={[styles.key, styles.benchmark]} />
        <Text as="span" look="bodySmall" tone="muted">
          {t({ en: "S&P 500", zh: "标普 500" })}
        </Text>
        <Text as="span" look="bodySmall" weight="semibold" numeric>
          {benchmark}
        </Text>
      </span>
    </div>
  );
}
