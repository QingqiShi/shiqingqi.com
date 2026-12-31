"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import type { Confidence } from "../decisions/confidence-levels.ts";
import { weightOf, type HeldStock } from "../views/stocks-on.ts";
import { formatPercent } from "./format-percent.ts";
import type { RepeatedHoldings } from "./repeated-holdings.ts";
import { useConfidenceWord } from "./use-confidence-word.ts";

const HEIGHT = "2.75rem";
/** More symbols than this do not fit in one line, so they are counted. */
const MOST_NAMED = 3;

const styles = stylex.create({
  bar: {
    display: "flex",
    columnGap: rhythm.inline,
    blockSize: HEIGHT,
    overflow: "hidden",
  },
  share: (pct: number) => ({
    flexGrow: pct,
    flexShrink: 1,
    flexBasis: 0,
    minInlineSize: border.size_2,
  }),
  // A symbol that is wider than its holding wraps to a second line, which the box cuts off.
  holding: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "center",
    overflow: "hidden",
    color: color.primaryForeground,
    backgroundColor: color.primary,
  },
  firstLine: {
    inlineSize: 0,
    blockSize: HEIGHT,
  },
  symbol: {
    display: "flex",
    alignItems: "center",
    blockSize: HEIGHT,
    paddingInline: space._0,
    whiteSpace: "nowrap",
    fontWeight: font.weight_6,
  },
  // Not `muted`, which is also the fill of a row under the pointer.
  rest: { backgroundColor: color.primarySubtle },
  line: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: rhythm.item,
  },
});

/** The whole fund as one bar, with the holdings in it, the largest first. */
function StakeBar({ holdings }: { holdings: readonly HeldStock[] }) {
  const rest = 100 - weightOf(holdings);
  return (
    <span css={[corner.radius_3, styles.bar]}>
      {holdings.map(({ symbol, weightPct }) => (
        <span key={symbol} css={[styles.holding, styles.share(weightPct)]}>
          <span css={styles.firstLine} />
          <span css={[typeRole.caption, styles.symbol]}>{symbol}</span>
        </span>
      ))}
      {rest < 0.05 ? null : <span css={[styles.rest, styles.share(rest)]} />}
    </span>
  );
}

/** A sentence with its figure, for `{figure}`, set apart. */
function WithFigure({ text, figure }: { text: string; figure: string }) {
  const [before, after] = text.split("{figure}");
  return (
    <>
      {before}
      <Text as="span" look="bodySmall" weight="semibold" numeric>
        {figure}
      </Text>
      {after}
    </>
  );
}

function Sureness({ confidence }: { confidence: Confidence }) {
  return (
    <WithFigure
      text={t({ en: "{figure} confidence", zh: "把握：{figure}" })}
      figure={useConfidenceWord(confidence)}
    />
  );
}

/** Says that some of the holdings also count in the weight of another view. */
function RepeatedText({ repeated }: { repeated: RepeatedHoldings }) {
  const { symbols, views } = repeated;
  const comma = t({ en: ", ", zh: "、" });
  const who =
    symbols.length > MOST_NAMED
      ? t({ en: "{n} stocks", zh: "{n} 只" }).replace(
          "{n}",
          String(symbols.length),
        )
      : symbols.join(comma);
  return (
    views === 2
      ? t({ en: ", {who} in both", zh: "，{who} 两边都算" })
      : t({ en: ", {who} in each", zh: "，{who} 每条都算" })
  ).replace("{who}", who);
}

/** How much of the fund rests on a view, and how sure the manager is of it. */
export function ViewStake({
  holdings,
  confidence,
  repeated = null,
  noStake,
}: {
  /** The holdings whose current case rests on the view, the largest first. */
  holdings: readonly HeldStock[];
  /** Null for a view that the manager dropped. */
  confidence: Confidence | null;
  repeated?: RepeatedHoldings | null;
  /** What stands in place of the share of the fund when no holding rests on the view. */
  noStake?: ReactNode;
}) {
  return (
    <span css={stack.tight}>
      {holdings.length === 0 ? null : <StakeBar holdings={holdings} />}
      <span css={styles.line}>
        <Text as="span" look="bodySmall" tone="muted">
          {holdings.length === 0 ? (
            (noStake ??
            t({
              en: "None of the fund is on it",
              zh: "基金没有押在上面",
            }))
          ) : (
            <WithFigure
              text={t({
                en: "{figure} of the fund on it",
                zh: "押了基金的 {figure}",
              })}
              figure={formatPercent(weightOf(holdings), { digits: 0 })}
            />
          )}
          {repeated === null ? null : <RepeatedText repeated={repeated} />}
        </Text>
        {confidence === null ? null : (
          <Text as="span" look="bodySmall" tone="muted">
            <Sureness confidence={confidence} />
          </Text>
        )}
      </span>
    </span>
  );
}
