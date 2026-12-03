"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import type { AfterFill } from "../orders/after-fill.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";

const styles = stylex.create({
  bar: {
    display: "flex",
    gap: rhythm.inline,
    blockSize: space._2,
    overflow: "hidden",
  },
  share: (pct: number) => ({
    flexGrow: pct,
    flexShrink: 1,
    flexBasis: 0,
  }),
  dot: {
    flexShrink: 0,
    inlineSize: space._1,
    blockSize: space._1,
  },
  stock: { backgroundColor: color.primary },
  others: { backgroundColor: color.mutedForeground },
  cash: { backgroundColor: color.input },
});

/** The fund as one bar after an order fills: the order's stock, the other holdings and the cash. */
export function FundSplitBar({
  symbol,
  after,
}: {
  symbol: string;
  after: AfterFill;
}) {
  const parts = [
    { key: "stock", name: symbol, pct: after.weightPct },
    {
      key: "others",
      name: t({ en: "Other holdings", zh: "其他持仓" }),
      pct: after.othersPct,
    },
    { key: "cash", name: t({ en: "Cash", zh: "现金" }), pct: after.cashPct },
  ] as const;
  const shown = parts.filter((part) => part.pct >= 0.05);
  const before =
    after.beforePct < 0.05
      ? null
      : t({ en: "{symbol} now {pct}", zh: "{symbol} 现在占 {pct}" })
          .replace("{symbol}", symbol)
          .replace("{pct}", formatPercent(after.beforePct));
  return (
    <div css={stack.tight}>
      <Text as="p" look="label">
        {t({ en: "The fund after this order fills", zh: "这笔成交后的仓位" })}
      </Text>
      <div aria-hidden css={[corner.radius_round, styles.bar]}>
        {shown.map((part) => (
          <span
            key={part.key}
            css={[styles[part.key], styles.share(part.pct)]}
          />
        ))}
      </div>
      <div css={cluster.item}>
        {shown.map((part) => (
          <span key={part.key} css={cluster.inline}>
            <span
              aria-hidden
              css={[corner.radius_round, styles.dot, styles[part.key]]}
            />
            <Text as="span" look="bodySmall" numeric>
              {`${part.name} ${formatPercent(part.pct)}`}
            </Text>
          </span>
        ))}
      </div>
      <Text as="p" look="caption" tone="muted" measure="none" numeric>
        <MetaLine
          facts={[
            t({ en: "Fund value {nav}", zh: "基金净值 {nav}" }).replace(
              "{nav}",
              formatMoney(after.nav),
            ),
            t({ en: "{cash} in cash", zh: "剩余现金 {cash}" }).replace(
              "{cash}",
              formatMoney(after.cash),
            ),
            before,
          ]}
        />
      </Text>
    </div>
  );
}
