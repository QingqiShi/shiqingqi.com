"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { barDelay, besideDay } from "#src/pet/bars-plot.ts";
import type { mergeTotals } from "#src/pet/calendar.ts";
import { drawingInk } from "#src/pet/drawing-ink.stylex.ts";
import { fillTemplate } from "#src/pet/fill-template.ts";
import { withCommas } from "#src/pet/format-tokens.ts";
import { LABEL_SIZE } from "#src/pet/heatmap-grid.ts";
import {
  barSegment,
  DOT_Y,
  MERGES_BASE,
  MERGES_HEIGHT,
  mergeReadings,
  mergesKey,
  type MergesPlot,
  mergesPlot,
} from "#src/pet/merges-plot.ts";
import type { PetCopy, PetMergeDay } from "#src/pet/types.ts";
import { createMergesPainter } from "./create-merges-painter.ts";
import { DayLens } from "./day-lens.tsx";
import { lensMark } from "./lens-mark.stylex.ts";

type DailyMergesProps = {
  /** A note at the end of the title. */
  aside: string;
  width: number;
  days: readonly PetMergeDay[];
  totals: ReturnType<typeof mergeTotals>;
  isIntro: boolean;
  copy: PetCopy;
};

/** The changed lines of each day as bars, with a dot for its pull requests below. */
export function DailyMerges({
  aside,
  width,
  days,
  totals,
  isIntro,
  copy,
}: DailyMergesProps) {
  const plot = mergesPlot(width, days);
  const readings = mergeReadings(days, copy);
  const last = plot.count - 1;
  const delayOf = (index: number) =>
    lensMark.delay(barDelay(index, plot.count));

  return (
    <DayLens
      title={t({ en: "Daily merges", zh: "每日合并" })}
      aside={aside}
      summary={fillTemplate(
        t({
          en: "{prs} PRs merged in the last {days} days: {added} lines added, {deleted} removed",
          zh: "最近 {days} 天合并 {prs} 个 PR：新增 {added} 行，删除 {deleted} 行",
        }),
        {
          days: days.length,
          prs: totals.prs,
          added: withCommas(totals.additions),
          deleted: withCommas(totals.deletions),
        },
      )}
      plot={plot}
      height={MERGES_HEIGHT}
      readings={readings}
      numberedDays={besideDay}
      inkOf={() => styles.onPrs}
      dropOf={(index) =>
        days[index].prs === 0
          ? { text: "0", fill: styles.noDrop, ink: styles.onNoDrop }
          : {
              text: String(days[index].prs),
              fill: styles.prs,
              ink: styles.onPrs,
            }
      }
      createPainter={createMergesPainter}
      labels={
        <Key width={width} totals={totals} today={days[last]} copy={copy} />
      }
    >
      <line
        x2={width}
        y1={MERGES_BASE + 0.5}
        y2={MERGES_BASE + 0.5}
        css={styles.axis}
      />
      <rect
        data-picked
        y={plot.top - 4}
        width={plot.pitch}
        height={plot.bottom - plot.top + 4}
        rx={2}
        css={[lensMark.hidden, styles.pickedColumn]}
      />
      <g data-bars>
        {days.map((day, i) => (
          <g
            key={day.day}
            css={[
              lensMark.bar,
              i !== last && styles.ordinary,
              isIntro && lensMark.grow,
              isIntro && delayOf(i),
            ]}
          >
            {i === last ? (
              <rect
                x={i * plot.pitch}
                y={plot.top - 4}
                width={plot.pitch}
                height={plot.bottom - plot.top + 4}
                rx={2}
                css={styles.today}
              />
            ) : null}
            <Bar plot={plot} index={i} />
          </g>
        ))}
      </g>
      <g data-dots>
        {plot.dots.map((radius, i) => (
          <circle
            key={i}
            cx={(i + 0.5) * plot.pitch}
            cy={DOT_Y}
            r={radius}
            css={[
              lensMark.base,
              styles.prs,
              i !== last && styles.ordinaryDot,
              isIntro && lensMark.pop,
              isIntro && delayOf(i),
            ]}
          />
        ))}
      </g>
      <g data-today>
        {days[last].prs === 0 ? (
          <circle
            cx={(last + 0.5) * plot.pitch}
            cy={DOT_Y}
            r={2.5}
            css={styles.todayRing}
          />
        ) : null}
        <circle
          cx={(last + 0.5) * plot.pitch}
          cy={DOT_Y}
          r={3}
          css={[styles.todayRing, lensMark.ripple]}
        />
      </g>
    </DayLens>
  );
}

/** One bar: the added lines, and the removed ones on top. Where it is wide enough, its top is rounded. */
function Bar({ plot, index }: { plot: MergesPlot; index: number }) {
  const top = plot.tops[index];
  const middle = MERGES_BASE - plot.addedHeights[index];

  return (
    <>
      <path
        d={barSegment(plot, index, middle, MERGES_BASE)}
        css={styles.added}
      />
      {middle > top ? (
        <path d={barSegment(plot, index, top, middle)} css={styles.removed} />
      ) : null}
    </>
  );
}

type KeyProps = Pick<DailyMergesProps, "width" | "totals" | "copy"> & {
  today: PetMergeDay;
};

function Key({ width, totals, today, copy }: KeyProps) {
  const key = mergesKey(width, totals, today, copy);

  return (
    <g fontSize={LABEL_SIZE} css={styles.text}>
      {key.entries.map(({ kind, label, value, x }) => (
        <g key={kind}>
          {kind === "prs" ? (
            <circle
              cx={x + 5}
              cy={7}
              r={4}
              css={[styles.prs, styles.ordinaryDot]}
            />
          ) : (
            <rect
              x={x}
              y={2}
              width={10}
              height={10}
              rx={2.5}
              css={[styles.ordinary, keyFills[kind]]}
            />
          )}
          <text x={x + 13} y={LABEL_SIZE}>
            {label}
            <tspan css={styles.value}>{value}</tspan>
          </text>
        </g>
      ))}
      <text x={width} y={LABEL_SIZE} textAnchor="end">
        {key.today.map(({ kind, text }) => (
          <tspan key={kind} css={todayInks[kind]}>
            {text}
          </tspan>
        ))}
      </text>
    </g>
  );
}

const styles = stylex.create({
  axis: {
    stroke: "light-dark(rgba(0,0,0,0.14), rgba(255,255,255,0.16))",
  },
  ordinary: { opacity: drawingInk.barOpacity },
  ordinaryDot: { opacity: 0.8 },
  today: {
    fill: "light-dark(rgba(0,0,0,0.045), rgba(255,255,255,0.055))",
  },
  pickedColumn: {
    fill: "light-dark(rgba(0,0,0,0.12), rgba(255,255,255,0.18))",
  },
  added: { fill: "light-dark(#1A7F37, #3FB950)" },
  removed: { fill: "light-dark(#CF222E, #F85149)" },
  prs: { fill: "light-dark(#8250DF, #A371F7)" },
  onPrs: { fill: "light-dark(#ffffff, #1d0b3d)" },
  noDrop: { fill: color.muted },
  onNoDrop: { fill: color.mutedForeground },
  todayRing: { fill: "none", stroke: "light-dark(#8250DF, #A371F7)" },
  text: { fill: drawingInk.label },
  value: { fill: "light-dark(#5e5d59, #a6a39b)" },
  todayPrs: { fill: "light-dark(#6639BA, #C4A5FA)" },
});

const keyFills = { added: styles.added, removed: styles.removed };
const todayInks = {
  ...keyFills,
  prs: styles.todayPrs,
  none: styles.text,
};
