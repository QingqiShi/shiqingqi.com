"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { useId, type KeyboardEvent, type PointerEvent } from "react";
import type { HistoryPoint } from "../views/load-fund-state.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { niceTicks } from "./nice-ticks.ts";
import { useElementWidth } from "./use-element-width.ts";

/** A point of the value chart: a close, or the fund now. */
export type ChartPoint = Pick<
  HistoryPoint,
  | "date"
  | "nav"
  | "teamExpenses"
  | "benchmark"
  | "returnPct"
  | "benchmarkPct"
  | "now"
>;

/**
 * Names a point of the value chart: a close by its date in `style`, and the
 * point for now (`HistoryPoint.now`) as "Now", with the date of the closes
 * that value it when `close` is given.
 */
export function usePointLabel(): (
  point: Pick<ChartPoint, "date" | "now">,
  style: "day" | "weekday",
  close?: string | null,
) => string {
  const locale = useLocale();
  const now = t({ en: "Now", zh: "现在" });
  const nowAtClose = t({
    en: "Now, at the close of {date}",
    zh: "现在，按 {date} 收盘价",
  });
  return (point, style, close = null) => {
    if (!point.now) return displayDate(point.date, locale, style);
    return close === null
      ? now
      : nowAtClose.replace("{date}", displayDate(close, locale, "day"));
  };
}

const HEIGHT = 200;
const TOP = 16;
const AXIS = 22;
const TABLE_ROWS = 24;
const TICK_CHARACTER = 8;
const TICK_GAP = 4;

const styles = stylex.create({
  plot: {
    position: "relative",
    touchAction: "pan-y",
    userSelect: "none",
    cursor: "crosshair",
  },
  svg: {
    display: "block",
    overflow: "visible",
  },
  gridline: {
    stroke: color.border,
    strokeWidth: 1,
    shapeRendering: "crispEdges",
  },
  axisLabel: {
    fill: color.mutedForeground,
  },
  line: {
    fill: "none",
    strokeWidth: 2,
    strokeLinejoin: "round",
    strokeLinecap: "round",
  },
  fund: {
    stroke: color.primary,
  },
  benchmark: {
    stroke: color.mutedForeground,
    strokeDasharray: "4 4",
  },
  crosshair: {
    stroke: color.mutedForeground,
    strokeWidth: 1,
    shapeRendering: "crispEdges",
  },
  dot: {
    stroke: color.card,
    strokeWidth: 2,
  },
  fundDot: {
    fill: color.primary,
  },
  benchmarkDot: {
    fill: color.mutedForeground,
  },
});

/** A line through the points that have a value, with a gap where a point has none. */
function pathOf(xs: readonly number[], ys: readonly (number | null)[]): string {
  let path = "";
  let drawing = false;
  xs.forEach((x, index) => {
    const y = ys[index];
    if (y === null) {
      drawing = false;
      return;
    }
    path += `${drawing ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    drawing = true;
  });
  return path;
}

function anchorOf(index: number, last: number): "start" | "end" | "middle" {
  if (index === 0) return "start";
  return index === last ? "end" : "middle";
}

function nearestIndex(xs: readonly number[], x: number): number {
  let best = 0;
  for (let index = 1; index < xs.length; index += 1) {
    if (Math.abs(xs[index] - x) < Math.abs(xs[best] - x)) best = index;
  }
  return best;
}

/** The minimum range of the axis on each side of the start, in percent, so that a flat line looks flat. */
const LEAST_PCT = 1;

/**
 * The fund and the benchmark at each close, in percent since the start.
 * The user reads a day by pointing, dragging a finger or using the arrow
 * keys. `onActive` receives the day's index, and null when the reading ends.
 * A visually hidden table gives assistive technology the values.
 */
export function NavPlot({
  points,
  active,
  onActive,
}: {
  points: readonly ChartPoint[];
  active: number | null;
  onActive: (index: number | null) => void;
}) {
  const pointLabel = usePointLabel();
  const titleId = useId();
  const { ref, width } = useElementWidth<HTMLDivElement>();

  const fundPcts = points.map((point) => point.returnPct);
  const benchmarkPcts = points.map((point) => point.benchmarkPct);
  const values = [
    ...fundPcts,
    ...benchmarkPcts.filter((value) => value !== null),
  ];
  const { ticks, low, high } = niceTicks(
    Math.min(...values, -LEAST_PCT),
    Math.max(...values, LEAST_PCT),
    4,
  );
  const plotBottom = HEIGHT - AXIS;
  const yOf = (value: number) =>
    plotBottom - ((value - low) / (high - low)) * (plotBottom - TOP);
  const tickLabels = ticks.map((tick) => formatPercent(tick, { signed: true }));
  const left =
    Math.max(...tickLabels.map((label) => label.length)) * TICK_CHARACTER +
    TICK_GAP;
  const last = points.length - 1;
  const xs = points.map(
    (_, index) =>
      left + (last === 0 ? 0.5 : index / last) * Math.max(width - left, 0),
  );
  const fundYs = fundPcts.map(yOf);
  const benchmarkYs = benchmarkPcts.map((value) =>
    value === null ? null : yOf(value),
  );
  const activeBenchmarkY = active === null ? null : benchmarkYs[active];

  const fundLabel = t({ en: "Fund", zh: "基金" });
  const plotTitle = t({
    en: "The fund's return since the start against the S&P 500",
    zh: "基金起步以来收益，对比标普 500",
  });

  const pickAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onActive(nearestIndex(xs, event.clientX - box.left));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = event.key === "ArrowLeft" ? -1 : 1;
      onActive(Math.min(Math.max((active ?? last) + step, 0), last));
    } else if (event.key === "Escape") {
      onActive(null);
    }
  };

  const dateLabels =
    width === 0
      ? []
      : [0, Math.round(last / 2), last]
          .filter((index, position, all) => all.indexOf(index) === position)
          .map((index) => ({
            index,
            anchor: anchorOf(index, last),
          }));

  const step = Math.max(Math.ceil(points.length / TABLE_ROWS), 1);
  const tableRows = points.filter((_, index) => (last - index) % step === 0);

  return (
    <>
      <div
        ref={ref}
        tabIndex={0}
        role="group"
        aria-label={`${fundLabel}${t({ en: ". ", zh: "。" })}${t({
          en: "Use the arrow keys to read each day.",
          zh: "用方向键逐日查看。",
        })}`}
        css={[corner.radius_2, a11y.focusRing, styles.plot]}
        onPointerDown={pickAt}
        onPointerMove={pickAt}
        onPointerLeave={() => {
          onActive(null);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          onActive(null);
        }}
      >
        <svg
          role="img"
          aria-labelledby={titleId}
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${String(width)} ${String(HEIGHT)}`}
          css={styles.svg}
        >
          <title id={titleId}>{plotTitle}</title>
          {width === 0 ? null : (
            <>
              {ticks.map((tick) => (
                <line
                  key={tick}
                  x1={left}
                  x2={width}
                  y1={Math.round(yOf(tick)) + 0.5}
                  y2={Math.round(yOf(tick)) + 0.5}
                  css={styles.gridline}
                />
              ))}
              <path
                d={pathOf(xs, benchmarkYs)}
                css={[styles.line, styles.benchmark]}
              />
              <path d={pathOf(xs, fundYs)} css={[styles.line, styles.fund]} />
              {ticks.map((tick, index) => (
                <text
                  key={tick}
                  x={0}
                  y={yOf(tick)}
                  dominantBaseline="central"
                  css={[
                    typeRole.caption,
                    typeModifier.numeric,
                    styles.axisLabel,
                  ]}
                >
                  {tickLabels[index]}
                </text>
              ))}
              {active === null ? null : (
                <>
                  <line
                    x1={Math.round(xs[active]) + 0.5}
                    x2={Math.round(xs[active]) + 0.5}
                    y1={TOP}
                    y2={plotBottom}
                    css={styles.crosshair}
                  />
                  {activeBenchmarkY === null ? null : (
                    <circle
                      cx={xs[active]}
                      cy={activeBenchmarkY}
                      r={4}
                      css={[styles.dot, styles.benchmarkDot]}
                    />
                  )}
                  <circle
                    cx={xs[active]}
                    cy={fundYs[active]}
                    r={4}
                    css={[styles.dot, styles.fundDot]}
                  />
                </>
              )}
              {dateLabels.map((label) => (
                <text
                  key={label.index}
                  x={xs[label.index]}
                  y={HEIGHT - 4}
                  textAnchor={label.anchor}
                  css={[typeRole.caption, styles.axisLabel]}
                >
                  {pointLabel(points[label.index], "day")}
                </text>
              ))}
            </>
          )}
        </svg>
      </div>
      <div css={a11y.srOnly}>
        <table>
          <caption>
            {t({ en: "Return since the start", zh: "起步以来收益" })}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t({ en: "Date", zh: "日期" })}</th>
              <th scope="col">{fundLabel}</th>
              <th scope="col">{t({ en: "Benchmark", zh: "基准" })}</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.map((point) => (
              <tr key={point.now ? "now" : point.date}>
                <th scope="row">
                  {point.now ? pointLabel(point, "day") : point.date}
                </th>
                <td>{formatPercent(point.returnPct, { signed: true })}</td>
                <td>
                  {point.benchmarkPct === null
                    ? "—"
                    : formatPercent(point.benchmarkPct, { signed: true })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
