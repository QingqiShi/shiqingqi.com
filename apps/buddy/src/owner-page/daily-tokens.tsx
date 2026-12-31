"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { useId } from "react";
import { barDelay, besideDay } from "#src/pet/bars-plot.ts";
import { trendText } from "#src/pet/build-view.ts";
import { drawingInk } from "#src/pet/drawing-ink.stylex.ts";
import { fillTemplate } from "#src/pet/fill-template.ts";
import { formatTokens } from "#src/pet/format-tokens.ts";
import { LABEL_SIZE } from "#src/pet/heatmap-grid.ts";
import {
  restingTrendPaths,
  TREND_HEIGHT,
  trendPlot,
  trendReadings,
  trendStats,
} from "#src/pet/trend-plot.ts";
import type { PetCopy, UsageDay } from "#src/pet/types.ts";
import { createTrendPainter } from "./create-trend-painter.ts";
import { DayLens } from "./day-lens.tsx";
import { lensMark } from "./lens-mark.stylex.ts";

type DailyTokensProps = {
  width: number;
  days: readonly UsageDay[];
  isIntro: boolean;
  copy: PetCopy;
};

/** The tokens of each day as bars, with the 7-day average as a line. */
export function DailyTokens({ width, days, isIntro, copy }: DailyTokensProps) {
  const areaId = useId();
  const plot = trendPlot(width, days);
  const readings = trendReadings(days, copy);
  const { line, area } = restingTrendPaths(plot);
  const stats = trendStats(days.map((d) => d.tokens));
  const last = plot.count - 1;

  return (
    <DayLens
      title={t({ en: "Daily tokens", zh: "每日 token" })}
      summary={fillTemplate(
        t({
          en: "Daily tokens over the last {n} days. {stats}",
          zh: "每日 token，最近 {n} 天，{stats}",
        }),
        { n: days.length, stats: trendText(days, copy) },
      )}
      plot={plot}
      height={TREND_HEIGHT}
      readings={readings}
      numberedDays={besideDay}
      inkOf={() => styles.figure}
      dropOf={(index) => ({
        text: readings[index].figure ?? "",
        fill: styles.clay,
        ink: styles.onClay,
      })}
      createPainter={createTrendPainter}
      labels={
        <>
          <text y={LABEL_SIZE} fontSize={LABEL_SIZE} css={styles.peak}>
            {fillTemplate(copy.trend.peak, { value: formatTokens(stats.peak) })}
          </text>
          <text
            x={width}
            y={LABEL_SIZE}
            textAnchor="end"
            fontSize={LABEL_SIZE}
            css={styles.average}
          >
            {fillTemplate(copy.trend.average, {
              value: formatTokens(stats.average),
            })}
          </text>
        </>
      }
    >
      <defs>
        <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D97757" stopOpacity=".45" />
          <stop offset="1" stopColor="#D97757" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g data-bars>
        {plot.tops.map((top, i) => (
          <rect
            key={i}
            x={(i + 0.5) * plot.pitch - plot.barWidth / 2}
            y={top}
            width={plot.barWidth}
            height={plot.bottom - top}
            rx={plot.pitch > 4 ? 1 : 0}
            css={[
              lensMark.bar,
              styles.bar,
              isIntro && lensMark.grow,
              isIntro && lensMark.delay(barDelay(i, plot.count)),
            ]}
          />
        ))}
      </g>
      <rect data-picked rx={2} css={[lensMark.hidden, styles.clay]} />
      <path data-area d={area} fill={`url(#${areaId})`} />
      <path
        data-line
        d={line}
        pathLength={1}
        css={[styles.line, styles.glow, isIntro && lensMark.draw]}
      />
      <path
        data-line
        d={line}
        pathLength={1}
        css={[styles.line, isIntro && lensMark.draw]}
      />
      <g data-today>
        <circle
          cx={(last + 0.5) * plot.pitch}
          cy={plot.averages[last]}
          r={3}
          css={[styles.todayRing, lensMark.ripple]}
        />
        <circle
          cx={(last + 0.5) * plot.pitch}
          cy={plot.averages[last]}
          r={3}
          css={styles.clay}
        />
      </g>
      <circle data-bead r={4} css={[lensMark.hidden, styles.bead]} />
    </DayLens>
  );
}

const styles = stylex.create({
  bar: { fill: "light-dark(rgba(0,0,0,0.12), rgba(255,255,255,0.14))" },
  clay: { fill: "#D97757" },
  onClay: { fill: "#2e1006" },
  // The line of the average can run behind a number.
  figure: {
    fill: color.foreground,
    stroke: color.background,
    strokeWidth: 3,
    strokeLinejoin: "round",
    paintOrder: "stroke",
  },
  peak: { fill: drawingInk.label },
  average: { fill: "light-dark(#B4532F, #E8906F)" },
  line: {
    fill: "none",
    stroke: "#D97757",
    strokeWidth: 2,
    strokeLinejoin: "round",
    strokeLinecap: "round",
  },
  glow: { stroke: "#F0997B", strokeWidth: 5, strokeOpacity: 0.25 },
  todayRing: { stroke: "#D97757" },
  bead: { fill: "#D97757", stroke: color.background, strokeWidth: 2 },
});
