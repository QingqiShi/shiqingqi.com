import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, layer, rhythm, space } from "@tuja/ui/tokens.stylex";
import { type Ref, useId, useLayoutEffect, useRef, useState } from "react";
import { clamp } from "#src/pet/clamp.ts";
import { drawingInk } from "#src/pet/drawing-ink.stylex.ts";
import {
  type HeatmapDay,
  type HeatmapGrid,
  heatmapKey,
  LABEL_SIZE,
  monthLabels,
  placeOfIndex,
  RING_GAP,
  RING_STROKE,
  SWATCH_SIZE,
} from "#src/pet/heatmap-grid.ts";
import { FONT, textWidth } from "#src/pet/svg.ts";
import type { PetCopy } from "#src/pet/types.ts";
import {
  createHeatmapLens,
  FIGURE_FONT,
  type HeatmapLensParts,
} from "./create-heatmap-lens.ts";
import { Record } from "./record.tsx";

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

/** The picked cell and the ones that touch its sides. Only these show a number, because on the others it would be too small to read. */
function cellsWithFigures(picked: number, count: number) {
  const { row } = placeOfIndex(picked);
  const cells = [picked, picked - 7, picked + 7];
  if (row > 0) cells.push(picked - 1);
  if (row < 6) cells.push(picked + 1);

  return cells.filter((index) => index >= 0 && index < count);
}

/**
 * A record with a year of days, one small cell for each. A finger, a mouse or
 * the arrow keys pick a day and grow the cells around it, so that its number
 * can be read. `createHeatmapLens` does the moving.
 */
export function Heatmap({
  title,
  aside,
  look,
  grid,
  days,
  isIntro,
  copy,
}: HeatmapProps) {
  // The day and not the cell stays picked when midnight moves the grid.
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const haloId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const cellsRef = useRef<SVGGElement>(null);
  const todayRef = useRef<SVGRectElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const haloRef = useRef<SVGEllipseElement>(null);
  const ringRef = useRef<SVGRectElement>(null);
  const figuresRef = useRef<SVGGElement>(null);
  const dropRef = useRef<SVGGElement>(null);
  const dropRimRef = useRef<SVGPathElement>(null);
  const dropBodyRef = useRef<SVGPathElement>(null);
  const dropFigureRef = useRef<SVGTextElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<ReturnType<typeof createHeatmapLens>>(null);

  const picked =
    pickedDay === null
      ? null
      : clamp(pickedDay - grid.start, 0, grid.count - 1);
  const day = picked === null ? null : days[picked];
  const numbered = picked === null ? [] : cellsWithFigures(picked, grid.count);
  const pickedFigure = day?.figure ?? (day?.level === null ? NO_FIGURE : "");

  useLayoutEffect(() => {
    const parts = {
      root: rootRef.current,
      svg: svgRef.current,
      cells: cellsRef.current,
      today: todayRef.current,
      labels: labelsRef.current,
      halo: haloRef.current,
      ring: ringRef.current,
      figures: figuresRef.current,
      drop: dropRef.current,
      dropRim: dropRimRef.current,
      dropBody: dropBodyRef.current,
      dropFigure: dropFigureRef.current,
      label: labelRef.current,
    };
    if (!isMounted(parts)) return;
    const created = createHeatmapLens(parts, {
      onPick: setPickedDay,
      onOpenChange: setIsOpen,
    });
    lensRef.current = created;
    return () => {
      lensRef.current = null;
      created.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    lensRef.current?.show({
      grid,
      picked,
      figures: numbered.map((index) => ({
        index,
        em: textWidth(days[index].figure ?? "", 1),
      })),
      dropEm: textWidth(pickedFigure, 1),
    });
  });

  const { fills, inks } = looks[look];
  const pickedLevel = day?.level ?? 0;

  return (
    <Record title={title} aside={aside} isAsideHidden={isOpen}>
      <div css={a11y.srOnly}>{`${title} · ${aside}`}</div>
      <div
        ref={rootRef}
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={grid.count - 1}
        aria-valuenow={picked ?? grid.count - 1}
        aria-valuetext={(day ?? days[grid.count - 1]).spoken}
        css={[a11y.focusRing, styles.root, isOpen && styles.open]}
      >
        <svg
          ref={svgRef}
          aria-hidden="true"
          viewBox={`0 0 ${String(grid.width)} ${String(grid.height)}`}
          fontFamily={FONT}
          css={styles.svg}
        >
          <defs>
            <radialGradient id={haloId}>
              <stop offset={0} css={styles.haloStop} />
              <stop offset={0.62} stopOpacity={0.96} css={styles.haloStop} />
              <stop offset={1} stopOpacity={0} css={styles.haloStop} />
            </radialGradient>
          </defs>
          <Labels ref={labelsRef} grid={grid} look={look} copy={copy} />
          <ellipse
            ref={haloRef}
            rx={1}
            ry={1}
            fill={`url(#${haloId})`}
            css={styles.hidden}
          />
          <Cells
            ref={cellsRef}
            grid={grid}
            days={days}
            look={look}
            isIntro={isIntro}
          />
          <TodayRing ref={todayRef} grid={grid} look={look} />
          <g ref={figuresRef} css={styles.hidden}>
            {numbered.map((index) => (
              <text
                key={index}
                dy="0.36em"
                fontSize={FIGURE_FONT}
                css={[
                  typeModifier.numeric,
                  styles.figure,
                  inks[days[index].level ?? 0],
                ]}
              >
                {days[index].figure}
              </text>
            ))}
          </g>
          <rect
            ref={ringRef}
            x={-0.5}
            y={-0.5}
            width={1}
            height={1}
            rx={0.25}
            css={[styles.hidden, styles.ring]}
          />
          <g ref={dropRef} css={styles.hidden}>
            <path ref={dropRimRef} css={styles.dropRim} />
            <path ref={dropBodyRef} css={fills[pickedLevel]} />
            <text
              ref={dropFigureRef}
              dy="0.36em"
              fontSize={FIGURE_FONT}
              css={[typeModifier.numeric, styles.figure, inks[pickedLevel]]}
            >
              {pickedFigure}
            </text>
          </g>
        </svg>
        <div
          ref={labelRef}
          aria-hidden="true"
          css={[
            typeRole.caption,
            typeModifier.numeric,
            corner.radius_2,
            styles.hidden,
            styles.label,
          ]}
        >
          {day === null ? null : (
            <>
              {day.date}
              {day.note === null ? null : (
                <span css={styles.note}>{day.note}</span>
              )}
            </>
          )}
        </div>
      </div>
    </Record>
  );
}

type MaybeParts = {
  [Part in keyof HeatmapLensParts]: HeatmapLensParts[Part] | null;
};

function isMounted(parts: MaybeParts): parts is HeatmapLensParts {
  return Object.values(parts).every((part) => part !== null);
}

type CellsProps = Pick<HeatmapProps, "grid" | "days" | "look" | "isIntro"> & {
  ref: Ref<SVGGElement>;
};

function Cells({ ref, grid, days, look, isIntro }: CellsProps) {
  const { fills, entrance, delay } = looks[look];

  return (
    <g ref={ref}>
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
              styles.cell,
              fills[level ?? 0],
              level === null && styles.noData,
              isIntro && entrance,
              isIntro && styles.delay(delay(column, row)),
            ]}
          />
        );
      })}
    </g>
  );
}

type TodayRingProps = Pick<HeatmapProps, "grid" | "look"> & {
  ref: Ref<SVGRectElement>;
};

/** A ring that pulses around today. */
function TodayRing({ ref, grid, look }: TodayRingProps) {
  const { column, row } = placeOfIndex(grid.count - 1);

  return (
    <rect
      ref={ref}
      x={column * grid.pitch - RING_GAP}
      y={grid.top + row * grid.pitch - RING_GAP}
      width={grid.cell + 2 * RING_GAP}
      height={grid.cell + 2 * RING_GAP}
      rx={grid.cell * 0.3 + 1.5}
      strokeWidth={RING_STROKE}
      css={[styles.cell, styles.today, looks[look].stroke]}
    />
  );
}

type LabelsProps = Pick<HeatmapProps, "grid" | "look" | "copy"> & {
  ref: Ref<SVGGElement>;
};

/** The months over the grid and the key under it. */
function Labels({ ref, grid, look, copy }: LabelsProps) {
  const key = heatmapKey(grid, copy);

  return (
    <g ref={ref} fontSize={LABEL_SIZE} css={styles.text}>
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

const popKeyframes = stylex.keyframes({
  from: { scale: "0" },
  to: { scale: "1" },
});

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
  root: {
    position: "relative",
    borderRadius: border.radius_1,
    cornerShape: "squircle",
    touchAction: "pan-y",
    userSelect: "none",
    WebkitTapHighlightColor: "transparent",
  },
  // The grown cells reach over the records above and below.
  open: {
    zIndex: layer.content,
  },
  svg: {
    display: "block",
    position: "relative",
    inlineSize: "100%",
    overflow: "visible",
  },
  hidden: {
    opacity: 0,
  },
  cell: {
    transformBox: "fill-box",
    transformOrigin: "center",
  },
  noData: {
    opacity: 0.35,
  },
  pop: {
    animationName: {
      default: popKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.35s",
    animationTimingFunction: "cubic-bezier(.3,1.6,.5,1)",
    animationFillMode: "backwards",
  },
  glint: {
    animationName: {
      default: glintKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.7s",
    animationTimingFunction: "ease-out",
  },
  delay: (ms: number) => ({ animationDelay: `${String(ms)}ms` }),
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
  haloStop: { stopColor: color.background },
  ring: {
    fill: "none",
    stroke: color.foreground,
    strokeWidth: 2,
    vectorEffect: "non-scaling-stroke",
  },
  figure: {
    fontWeight: font.weight_6,
    textAnchor: "middle",
    pointerEvents: "none",
  },
  dropRim: {
    fill: color.background,
    stroke: color.background,
    strokeWidth: 6,
    strokeLinejoin: "round",
  },
  label: {
    position: "absolute",
    insetBlockStart: 0,
    insetInlineStart: 0,
    display: "flex",
    gap: rhythm.inline,
    paddingBlock: space._0,
    paddingInline: space._2,
    color: color.background,
    backgroundColor: color.foreground,
    whiteSpace: "nowrap",
    pointerEvents: "none",
  },
  note: {
    fontWeight: font.weight_6,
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
    entrance: styles.pop,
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
