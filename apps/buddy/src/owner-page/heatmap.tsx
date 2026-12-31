import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { drawingInk } from "#src/pet/drawing-ink.stylex.ts";
import {
  type HeatmapDay,
  type HeatmapGrid,
  heatmapKey,
  heatmapPlot,
  LABEL_SIZE,
  monthLabels,
  placeOfIndex,
  RING_GAP,
  RING_STROKE,
  SWATCH_SIZE,
} from "#src/pet/heatmap-grid.ts";
import type { PetCopy } from "#src/pet/types.ts";
import { createHeatmapPainter } from "./create-heatmap-painter.ts";
import { DayLens } from "./day-lens.tsx";
import { lensMark } from "./lens-mark.stylex.ts";

type HeatmapProps = {
  title: string;
  aside: string;
  look: keyof typeof looks;
  grid: HeatmapGrid;
  days: readonly HeatmapDay[];
  isIntro: boolean;
  copy: PetCopy;
};

const NO_FIGURE = "–";

/** The picked cell and the ones that touch its sides. */
function crossOf(picked: number) {
  const { row } = placeOfIndex(picked);
  const cells = [picked, picked - 7, picked + 7];
  if (row > 0) cells.push(picked - 1);
  if (row < 6) cells.push(picked + 1);

  return cells;
}

/** A year of days, one small cell for each, whose shade says how much the day had. */
export function Heatmap({
  title,
  aside,
  look,
  grid,
  days,
  isIntro,
  copy,
}: HeatmapProps) {
  const { fills, inks } = looks[look];

  return (
    <DayLens
      title={title}
      aside={aside}
      summary={`${title} · ${aside}`}
      plot={heatmapPlot(grid)}
      height={grid.height}
      readings={days}
      numberedDays={crossOf}
      inkOf={(index) => inks[days[index].level ?? 0]}
      dropOf={(index) => {
        const { figure, level } = days[index];
        return {
          text: figure ?? (level === null ? NO_FIGURE : ""),
          fill: fills[level ?? 0],
          ink: inks[level ?? 0],
        };
      }}
      createPainter={createHeatmapPainter}
      labels={<Labels grid={grid} look={look} copy={copy} />}
    >
      <Cells grid={grid} days={days} look={look} isIntro={isIntro} />
      <TodayRing grid={grid} look={look} />
      <rect
        data-ring
        x={-0.5}
        y={-0.5}
        width={1}
        height={1}
        rx={0.25}
        css={[lensMark.hidden, styles.ring]}
      />
    </DayLens>
  );
}

type CellsProps = Pick<HeatmapProps, "grid" | "days" | "look" | "isIntro">;

function Cells({ grid, days, look, isIntro }: CellsProps) {
  const { fills, entrance, delay } = looks[look];

  return (
    <g data-cells>
      {days.map(({ level }, i) => {
        const { column, row } = placeOfIndex(i);
        return (
          <rect
            key={i}
            x={column * grid.pitch}
            y={grid.top + row * grid.pitch}
            width={grid.cell}
            height={grid.cell}
            rx={grid.cell * 0.25}
            css={[
              lensMark.base,
              fills[level ?? 0],
              level === null && styles.noData,
              isIntro && entrance,
              isIntro && lensMark.delay(delay(column, row)),
            ]}
          />
        );
      })}
    </g>
  );
}

type TodayRingProps = Pick<HeatmapProps, "grid" | "look">;

/** A ring that pulses around today. */
function TodayRing({ grid, look }: TodayRingProps) {
  const { column, row } = placeOfIndex(grid.count - 1);

  return (
    <rect
      data-today
      x={column * grid.pitch - RING_GAP}
      y={grid.top + row * grid.pitch - RING_GAP}
      width={grid.cell + 2 * RING_GAP}
      height={grid.cell + 2 * RING_GAP}
      rx={grid.cell * 0.3 + 1.5}
      strokeWidth={RING_STROKE}
      css={[lensMark.base, styles.today, looks[look].stroke]}
    />
  );
}

type LabelsProps = Pick<HeatmapProps, "grid" | "look" | "copy">;

/** The months over the grid and the key under it. */
function Labels({ grid, look, copy }: LabelsProps) {
  const key = heatmapKey(grid, copy);

  return (
    <g fontSize={LABEL_SIZE} css={styles.text}>
      {monthLabels(grid, copy).map(({ x, label }) => (
        <text key={x} x={x} y={LABEL_SIZE}>
          {label}
        </text>
      ))}
      <text x={key.lessX} y={key.y + 9}>
        {copy.heatmap.less}
      </text>
      {looks[look].fills.map((fill, level) => (
        <rect
          key={level}
          x={key.swatchX(level)}
          y={key.y}
          width={SWATCH_SIZE}
          height={SWATCH_SIZE}
          rx={2.5}
          css={fill}
        />
      ))}
      <text x={key.moreX} y={key.y + 9}>
        {copy.heatmap.more}
      </text>
    </g>
  );
}

const glintKeyframes = stylex.keyframes({
  "0%": { filter: "brightness(1)" },
  "40%": { filter: "brightness(1.9)" },
  "100%": { filter: "brightness(1)" },
});

const pulseKeyframes = stylex.keyframes({
  "0%": { opacity: 1 },
  "50%": { opacity: 0.35 },
  "100%": { opacity: 1 },
});

const styles = stylex.create({
  noData: {
    opacity: 0.35,
  },
  glint: {
    animationName: {
      default: glintKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.7s",
    animationTimingFunction: "ease-out",
  },
  today: {
    fill: "none",
    animationName: {
      default: pulseKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.6s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  clayStroke: { stroke: "#D97757" },
  greenStroke: { stroke: "light-dark(#1A7F37, #39D353)" },
  text: { fill: drawingInk.label },
  ring: {
    fill: "none",
    stroke: color.foreground,
    strokeWidth: 2,
    vectorEffect: "non-scaling-stroke",
  },
});

const clayFill = stylex.create({
  _0: { fill: drawingInk.track },
  _1: { fill: "light-dark(#F5C4B3, #62301F)" },
  _2: { fill: "light-dark(#F0997B, #93442A)" },
  _3: { fill: "light-dark(#D97757, #C8603F)" },
  _4: { fill: "light-dark(#993C1D, #F0997B)" },
});

const greenFill = stylex.create({
  _0: { fill: drawingInk.track },
  _1: { fill: "light-dark(#9BE9A8, #0E4429)" },
  _2: { fill: "light-dark(#40C463, #006D32)" },
  _3: { fill: "light-dark(#30A14E, #26A641)" },
  _4: { fill: "light-dark(#216E39, #39D353)" },
});

/** The numbers on the cells of each shade. */
const clayInkFill = stylex.create({
  _0: { fill: color.mutedForeground },
  _1: { fill: "light-dark(#5a2412, #f6cdbd)" },
  _2: { fill: "light-dark(#4a1b0b, #ffe3d8)" },
  _3: { fill: "light-dark(#2e1006, #240b03)" },
  _4: { fill: "light-dark(#ffffff, #3a1206)" },
});

const greenInkFill = stylex.create({
  _0: { fill: color.mutedForeground },
  _1: { fill: "light-dark(#0d4420, #a9e8b9)" },
  _2: { fill: "light-dark(#062a12, #d5ffe0)" },
  _3: { fill: "light-dark(#03170a, #04240f)" },
  _4: { fill: "light-dark(#ffffff, #04240f)" },
});

const clay = [
  clayFill._0,
  clayFill._1,
  clayFill._2,
  clayFill._3,
  clayFill._4,
] as const;
const green = [
  greenFill._0,
  greenFill._1,
  greenFill._2,
  greenFill._3,
  greenFill._4,
] as const;
const clayInk = [
  clayInkFill._0,
  clayInkFill._1,
  clayInkFill._2,
  clayInkFill._3,
  clayInkFill._4,
] as const;
const greenInk = [
  greenInkFill._0,
  greenInkFill._1,
  greenInkFill._2,
  greenInkFill._3,
  greenInkFill._4,
] as const;

/** The Claude usage pops in cell by cell, and the GitHub contributions light up week by week. */
const looks = {
  clay: {
    fills: clay,
    inks: clayInk,
    stroke: styles.clayStroke,
    entrance: lensMark.pop,
    delay: (column: number, row: number) => column * 12 + row * 8,
  },
  green: {
    fills: green,
    inks: greenInk,
    stroke: styles.greenStroke,
    entrance: styles.glint,
    delay: (column: number) => column * 25,
  },
};
