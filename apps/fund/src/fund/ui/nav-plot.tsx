"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import type { HistoryPoint } from "../views/load-fund-state.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { linePlot } from "./line-plot.stylex.ts";
import { niceTicks } from "./nice-ticks.ts";
import { pathOf } from "./path-of.ts";
import { ReadingBox } from "./reading-box.tsx";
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
    zh: "现在，按 {date}收盘价",
  });
  return (point, style, close = null) => {
    if (!point.now) return displayDate(point.date, locale, style);
    return close === null
      ? now
      : nowAtClose.replace("{date}", displayDate(close, locale, "day"));
  };
}

/** `chart` has a scale and dates. `line` is the two lines alone, which may run to the edges of the screen. */
const FORMS = {
  chart: { height: 200, top: 16, below: 22, end: 0 },
  line: { height: 152, top: 14, below: 14, end: 12 },
} as const;
const TABLE_ROWS = 24;
const TICK_CHARACTER = 8;
const TICK_GAP = 4;

const styles = stylex.create({
  axisLabel: {
    fill: color.mutedForeground,
  },
  bold: { strokeWidth: 2.5 },
  fund: {
    stroke: color.primary,
  },
  benchmark: {
    stroke: color.mutedForeground,
    strokeDasharray: "4 4",
  },
  benchmarkDot: {
    fill: color.mutedForeground,
  },
});

function anchorOf(index: number, last: number): "start" | "end" | "middle" {
  if (index === 0) return "start";
  return index === last ? "end" : "middle";
}

/** The minimum range of the axis on each side of the start, in percent, so that a flat line looks flat. */
const LEAST_PCT = 1;

/**
 * The fund and the benchmark at each close, in percent since the start.
 * The user reads a day as `useLineReading` says. `onActive` receives the
 * day's index, and null when the reading ends. Next to the `chart` form, a
 * visually hidden table gives assistive technology every value.
 */
export function NavPlot({
  points,
  active,
  onActive,
  form = "chart",
  onOpen,
}: {
  points: readonly ChartPoint[];
  active: number | null;
  onActive: (index: number | null) => void;
  form?: keyof typeof FORMS;
  /** What a tap or a click on the lines opens. */
  onOpen?: () => void;
}) {
  const { height, top, below, end } = FORMS[form];
  const hasScale = form === "chart";
  const pointLabel = usePointLabel();
  const { ref, width } = useElementWidth<HTMLDivElement>();

  const fundPcts = points.map((point) => point.returnPct);
  const benchmarkPcts = points.map((point) => point.benchmarkPct);
  const values = [
    ...fundPcts,
    ...benchmarkPcts.filter((value) => value !== null),
  ];
  const least = Math.min(...values, -LEAST_PCT);
  const most = Math.max(...values, LEAST_PCT);
  const { ticks, low, high } = hasScale
    ? niceTicks(least, most, 4)
    : { ticks: [], low: least, high: most };
  const plotBottom = height - below;
  const yOf = (value: number) =>
    plotBottom - ((value - low) / (high - low)) * (plotBottom - top);
  const tickLabels = ticks.map((tick) => formatPercent(tick, { signed: true }));
  const left = hasScale
    ? Math.max(...tickLabels.map((label) => label.length)) * TICK_CHARACTER +
      TICK_GAP
    : 0;
  const last = points.length - 1;
  const xs = points.map(
    (_, index) =>
      left +
      (last === 0 ? 0.5 : index / last) * Math.max(width - left - end, 0),
  );
  const fundYs = fundPcts.map(yOf);
  const benchmarkYs = benchmarkPcts.map((value) =>
    value === null ? null : yOf(value),
  );
  const activeBenchmarkY = active === null ? null : benchmarkYs[active];

  const fundLabel = t({ en: "Fund", zh: "基金" });
  const pct = (value: number) => formatPercent(value, { signed: true });
  const read = points[active ?? last];
  const readText = [
    pointLabel(read, "weekday"),
    `${fundLabel} ${pct(read.returnPct)}`,
    read.benchmarkPct === null
      ? null
      : `${t({ en: "S&P 500", zh: "标普 500" })} ${pct(read.benchmarkPct)}`,
  ]
    .filter((part) => part !== null)
    .join(t({ en: ", ", zh: "，" }));
  const plotTitle = t({
    en: "The fund's return since the start against the S&P 500",
    zh: "基金起步以来收益，对比标普 500",
  });

  const dateLabels =
    width === 0 || !hasScale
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
      <ReadingBox
        ref={ref}
        width={width}
        height={height}
        title={plotTitle}
        value={readText}
        runsToEdges={!hasScale}
        xs={xs}
        active={active}
        onActive={onActive}
        onTap={onOpen}
      >
        {ticks.map((tick) => (
          <line
            key={tick}
            x1={left}
            x2={width}
            y1={Math.round(yOf(tick)) + 0.5}
            y2={Math.round(yOf(tick)) + 0.5}
            css={linePlot.hair}
          />
        ))}
        <path
          d={pathOf(xs, benchmarkYs)}
          css={[linePlot.line, styles.benchmark]}
        />
        <path
          d={pathOf(xs, fundYs)}
          css={[linePlot.line, !hasScale && styles.bold, styles.fund]}
        />
        {ticks.map((tick, index) => (
          <text
            key={tick}
            x={0}
            y={yOf(tick)}
            dominantBaseline="central"
            css={[typeRole.caption, typeModifier.numeric, styles.axisLabel]}
          >
            {tickLabels[index]}
          </text>
        ))}
        {active === null ? null : (
          <>
            <line
              x1={Math.round(xs[active]) + 0.5}
              x2={Math.round(xs[active]) + 0.5}
              y1={top}
              y2={plotBottom}
              css={linePlot.crosshair}
            />
            {activeBenchmarkY === null ? null : (
              <circle
                cx={xs[active]}
                cy={activeBenchmarkY}
                r={4}
                css={[linePlot.dot, styles.benchmarkDot]}
              />
            )}
            <circle
              cx={xs[active]}
              cy={fundYs[active]}
              r={4}
              css={linePlot.dot}
            />
          </>
        )}
        {dateLabels.map((label) => (
          <text
            key={label.index}
            x={xs[label.index]}
            y={height - 4}
            textAnchor={label.anchor}
            css={[typeRole.caption, styles.axisLabel]}
          >
            {pointLabel(points[label.index], "day")}
          </text>
        ))}
      </ReadingBox>
      {hasScale ? (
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
      ) : null}
    </>
  );
}
