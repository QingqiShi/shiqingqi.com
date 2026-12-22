"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { List } from "@tuja/ui/components/list";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { border, rhythm } from "@tuja/ui/tokens.stylex";
import type { PassedStock } from "../views/load-research.ts";
import { FirstRows } from "./first-rows.tsx";
import { formatPoints } from "./format-percent.ts";
import { passedChart } from "./passed-chart.stylex.ts";
import { FIGURE_GAP, passedScale, pointsText } from "./passed-scale.ts";
import { PathRow } from "./path-row.tsx";
import { stockPagePath } from "./stock-page-path.ts";
import { tallyPassed } from "./tally-passed.ts";

const SHOWN_FIRST = 8;
const WIDE = "@container (width >= 44rem)";
/** The room for a stock's symbol, and with it the name where there is room for both. */
const STOCK = "4.25rem";
const STOCK_WIDE = "16rem";
const BAR = "1.125rem";
const GAP = `${String(FIGURE_GAP)}rem`;

const styles = stylex.create({
  drawing: {
    position: "relative",
  },
  scale: (at: string, length: string) => ({
    [passedChart.index]: at,
    [passedChart.point]: length,
  }),
  row: {
    minBlockSize: "2.75rem",
    paddingBlock: 0,
  },
  columns: {
    display: "grid",
    gridTemplateColumns: {
      default: `${STOCK} minmax(0, 1fr)`,
      [WIDE]: `${STOCK_WIDE} minmax(0, 1fr)`,
    },
    alignItems: "center",
  },
  plot: {
    gridColumn: 2,
    position: "relative",
    blockSize: BAR,
  },
  stock: {
    display: "flex",
    flexDirection: { default: "column", [WIDE]: "row" },
    alignItems: { default: "flex-start", [WIDE]: "baseline" },
    columnGap: rhythm.tight,
    minInlineSize: 0,
  },
  name: { display: { default: "none", [WIDE]: "block" } },
  mark: {
    position: "absolute",
    insetBlock: 0,
  },
  bar: (points: number) => ({
    inlineSize: `max(${border.size_2}, ${passedChart.point} * ${String(points)})`,
  }),
  ahead: {
    insetInlineStart: passedChart.index,
    borderStartStartRadius: 0,
    borderEndStartRadius: 0,
    backgroundColor: color.primary,
  },
  behind: {
    insetInlineEnd: `calc(100% - ${passedChart.index})`,
    borderStartEndRadius: 0,
    borderEndEndRadius: 0,
    backgroundColor: `color-mix(in srgb, ${color.mutedForeground} 42%, transparent)`,
  },
  figure: {
    display: "flex",
    alignItems: "center",
  },
  figureAhead: (points: number) => ({
    insetInlineStart: `calc(${passedChart.index} + ${passedChart.point} * ${String(points)} + ${GAP})`,
  }),
  figureBehind: (points: number) => ({
    insetInlineEnd: `calc(100% - ${passedChart.index} + ${passedChart.point} * ${String(points)} + ${GAP})`,
  }),
  // The line lies over the rows, so that the fill of a row under the pointer does not cut it.
  over: {
    position: "absolute",
    inset: 0,
    alignItems: "stretch",
    pointerEvents: "none",
  },
  overPlot: { blockSize: "auto" },
  heads: { blockSize: "1.375rem" },
  line: {
    insetInlineStart: `calc(${passedChart.index} - ${border.size_1})`,
    inlineSize: border.size_2,
    backgroundColor: color.foreground,
  },
  indexName: {
    insetInlineStart: `clamp(1.625rem, ${passedChart.index}, 100% - 1.625rem)`,
    transform: "translateX(-50%)",
    whiteSpace: "nowrap",
  },
  sideStart: { insetInlineStart: 0 },
  sideEnd: { insetInlineEnd: 0 },
});

/** How the stocks that the fund passed on did against the S&P 500 since, in one sentence. */
function PassedTitle({ passed }: { passed: readonly PassedStock[] }) {
  const { kind, n } = tallyPassed(passed);
  const isOne = passed.length === 1;
  const texts = {
    allBehind: isOne
      ? t({
          en: "The one stock passed on lagged the S&P 500",
          zh: "放弃的 1 只跑输了标普 500",
        })
      : t({
          en: "All {all} stocks passed on lagged the S&P 500",
          zh: "放弃的 {all} 只都跑输了标普 500",
        }),
    allAhead: isOne
      ? t({
          en: "The one stock passed on beat the S&P 500",
          zh: "放弃的 1 只跑赢了标普 500",
        })
      : t({
          en: "All {all} stocks passed on beat the S&P 500",
          zh: "放弃的 {all} 只都跑赢了标普 500",
        }),
    someBehind: t({
      en: "Of {all} stocks passed on, {n} lagged the S&P 500",
      zh: "放弃的 {all} 只，{n} 只跑输了标普 500",
    }),
    someAhead: t({
      en: "Of {all} stocks passed on, {n} beat the S&P 500",
      zh: "放弃的 {all} 只，{n} 只跑赢了标普 500",
    }),
    count: isOne
      ? t({ en: "1 stock passed on", zh: "放弃了 1 只" })
      : t({ en: "{all} stocks passed on", zh: "放弃了 {all} 只" }),
  };
  return texts[kind]
    .replace("{all}", String(passed.length))
    .replace("{n}", String(n));
}

/** The same figure in words, for a reader who does not see the bar. */
function AgainstIndexText({ aheadPct }: { aheadPct: number | null }) {
  if (aheadPct === null) return t({ en: "No price yet", zh: "还没有价格" });
  if (aheadPct === 0) {
    return t({ en: "Level with the S&P 500", zh: "和标普 500 持平" });
  }
  return (
    aheadPct > 0
      ? t({
          en: "{pts} points ahead of the S&P 500",
          zh: "跑赢标普 500 {pts} 个百分点",
        })
      : t({
          en: "{pts} points behind the S&P 500",
          zh: "跑输标普 500 {pts} 个百分点",
        })
  ).replace("{pts}", formatPoints(Math.abs(aheadPct)));
}

function Bar({ aheadPct }: { aheadPct: number | null }) {
  const points = Math.abs(aheadPct ?? 0);
  const isBehind = (aheadPct ?? 0) < 0;
  return (
    <span aria-hidden css={styles.plot}>
      {points === 0 ? null : (
        <span
          css={[
            corner.radius_1,
            styles.mark,
            isBehind ? styles.behind : styles.ahead,
            styles.bar(points),
          ]}
        />
      )}
      <span
        css={[
          styles.mark,
          styles.figure,
          isBehind ? styles.figureBehind(points) : styles.figureAhead(points),
        ]}
      >
        <Text as="span" look="bodySmall" weight="semibold" numeric>
          {pointsText(aheadPct)}
        </Text>
      </span>
    </span>
  );
}

function StockRow({ stock }: { stock: PassedStock }) {
  const { symbol, name, aheadPct, isHeld } = stock;
  return (
    <PathRow path={stockPagePath(symbol)} caret={false} css={styles.row}>
      <span css={styles.columns}>
        <span css={styles.stock}>
          <Text as="span" look="body" weight="semibold" wrap="nowrap">
            {symbol}
          </Text>
          <span css={styles.name}>
            <Text as="span" look="bodySmall" tone="muted" lines={1}>
              {name}
            </Text>
          </span>
          {isHeld ? (
            <Text as="span" look="caption" tone="muted" wrap="nowrap">
              {t({ en: "Still held", zh: "还持有" })}
            </Text>
          ) : null}
        </span>
        <Bar aheadPct={aheadPct} />
        <span css={a11y.srOnly}>
          <AgainstIndexText aheadPct={aheadPct} />
        </span>
      </span>
    </PathRow>
  );
}

function StockRows({ stocks }: { stocks: readonly PassedStock[] }) {
  return (
    <div css={styles.drawing}>
      <List form="plain">
        {stocks.map((stock) => (
          <StockRow key={stock.symbol} stock={stock} />
        ))}
      </List>
      <div aria-hidden css={[styles.columns, styles.over]}>
        <span css={[styles.plot, styles.overPlot]}>
          <span css={[styles.mark, styles.line]} />
        </span>
      </div>
    </div>
  );
}

/** The names of the line and of its two sides, where a side has a bar. */
function Heads({ passed }: { passed: readonly PassedStock[] }) {
  const has = (side: number) =>
    passed.some(({ aheadPct }) => Math.sign(aheadPct ?? 0) === side);
  return (
    <div aria-hidden css={styles.columns}>
      <span css={[styles.plot, styles.heads]}>
        {has(-1) ? (
          <span css={[styles.mark, styles.sideStart]}>
            <Text as="span" look="caption" tone="muted">
              {t({ en: "Lagged", zh: "跑输" })}
            </Text>
          </span>
        ) : null}
        <span css={[styles.mark, styles.indexName]}>
          <Text as="span" look="caption" weight="semibold">
            {t({ en: "S&P 500", zh: "标普 500" })}
          </Text>
        </span>
        {has(1) ? (
          <span css={[styles.mark, styles.sideEnd]}>
            <Text as="span" look="caption" tone="muted">
              {t({ en: "Beat", zh: "跑赢" })}
            </Text>
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** Every stock that the fund passed on, against the S&P 500 since: a bar to the right of the line for one that beat it, to the left for one that lagged. */
export function PassedChart({ passed }: { passed: readonly PassedStock[] }) {
  const scale = passedScale(passed);
  return (
    <Section
      level={2}
      look="heading"
      title={<PassedTitle passed={passed} />}
      actions={
        <Text as="span" look="bodySmall" tone="muted">
          {t({ en: "Percentage points", zh: "百分点" })}
        </Text>
      }
      css={styles.scale(scale.index, scale.point)}
    >
      <FirstRows stocks={passed} count={SHOWN_FIRST}>
        {(some, isRest) => (
          <div>
            {isRest ? null : <Heads passed={passed} />}
            <StockRows stocks={some} />
          </div>
        )}
      </FirstRows>
    </Section>
  );
}
