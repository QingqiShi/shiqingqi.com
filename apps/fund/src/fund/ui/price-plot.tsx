"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, rhythm } from "@tuja/ui/tokens.stylex";
import { use, useId } from "react";
import type { WrittenScenarios } from "../decisions/scenarios-now.ts";
import type { PriceMark } from "../views/price-line-range.ts";
import {
  pricePoints,
  type PriceLine,
  type PricePoint,
} from "../views/price-points.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { lineBleed } from "./line-bleed.stylex.ts";
import { linePlot } from "./line-plot.stylex.ts";
import { pathOf } from "./path-of.ts";
import { ReadingBox } from "./reading-box.tsx";
import { spreadLabels } from "./spread-labels.ts";
import { toneOf } from "./tone-of.ts";
import { useElementWidth } from "./use-element-width.ts";
import { usePriceOutcomes, type PriceOutcome } from "./use-price-outcomes.ts";
import {
  useMarkNames,
  usePriceReadingText,
  type PriceReading,
} from "./use-price-reading-text.ts";

/** The prices that the manager expects need more height than the line alone. */
const HEIGHT = { line: 192, outcomes: 272 };
/** Room above and below the lines for a dot and a label over or under it. */
const PAD = 28;
/** The part of the drawing that is the past, where the other part is what the manager expects. */
const PAST = 0.58;
/** Room for the dot of the price now where nothing follows it. */
const END = 12;
const DOT = 4.5;
/** Room for "Now" under its dot, on each side. */
const NOW_HALF = 28;
const DIGIT = 8.5;

const styles = stylex.create({
  drawing: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    columnGap: rhythm.tight,
  },
  room: (blockSize: number) => ({ blockSize }),
  hidden: { visibility: "hidden" },
  past: { stroke: color.primary, strokeWidth: 2.5 },
  base: { stroke: color.primary, strokeDasharray: "5 5" },
  success: { stroke: color.success },
  destructive: { stroke: color.destructive },
  default: { stroke: color.mutedForeground },
  leader: { fill: "none", stroke: color.borderStrong, strokeWidth: 1 },
  ring: { fill: color.background, stroke: color.primary, strokeWidth: 2 },
  near: { stopOpacity: 0.02 },
  far: { stopOpacity: 0.18 },
  gain: { stopColor: color.success },
  loss: { stopColor: color.destructive },
  nowText: { fill: color.foreground, fontWeight: font.weight_6 },
  labels: { display: "grid", justifyItems: "start" },
  label: {
    gridRow: 1,
    gridColumn: 1,
    blockSize: "2.25rem",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    whiteSpace: "nowrap",
  },
  // As long as a label is tall, whatever the reader's text size.
  ruler: {
    position: "absolute",
    inlineSize: "2.25rem",
    visibility: "hidden",
  },
  labelAt: (y: string) => ({ transform: `translateY(calc(${y} - 50%))` }),
  muted: { color: color.mutedForeground },
  axis: { display: "grid", minBlockSize: "1rem", columnGap: 0 },
  axisColumns: (columns: string) => ({ gridTemplateColumns: columns }),
  legend: {
    display: "flex",
    flexWrap: "wrap",
    alignContent: "flex-start",
    columnGap: rhythm.tight,
  },
  nowCell: { textAlign: "center" },
  endCell: { textAlign: "end" },
});

/** A price as a label writes it: with cents only where they matter. */
function priceText(price: number): string {
  return formatMoney(price, {
    whole: Number.isInteger(price) || price >= 100,
  });
}

/** An open dot marks a buy or a pass, a filled diamond a sale. A pass takes an open square where the drawing also has buys. */
function MarkShape({
  kind,
  hasBuys,
  x,
  y,
}: {
  kind: PriceMark["kind"];
  hasBuys: boolean;
  x: number;
  y: number;
}) {
  if (kind === "buy" || (kind === "pass" && !hasBuys)) {
    return <circle cx={x} cy={y} r={DOT} css={styles.ring} />;
  }
  return (
    <rect
      x={x - DOT}
      y={y - DOT}
      width={DOT * 2}
      height={DOT * 2}
      transform={
        kind === "sell" ? `rotate(45 ${String(x)} ${String(y)})` : undefined
      }
      css={kind === "sell" ? linePlot.dot : styles.ring}
    />
  );
}

/**
 * Where the label of the price now stands: at the end of the line, above or
 * below it, on the side where it is nearer to its dot, and clear of the part
 * of the line that it stands over. Returns the baseline of its text.
 */
function nowLabelY(
  nowY: number,
  over: readonly number[],
  height: number,
): number {
  const above = Math.min(...over) - DOT - 8;
  const below = Math.max(...over) + DOT + 18;
  const fitsAbove = above > 12;
  const fitsBelow = below < height;
  if (fitsAbove && (!fitsBelow || nowY - above <= below - nowY)) return above;
  return below;
}

/** The height of a line at `x`, between the two points that it lies between. */
function yAt(xs: readonly number[], ys: readonly number[], x: number): number {
  const next = Math.max(
    xs.findIndex((at) => at >= x),
    1,
  );
  const before = next - 1;
  const share = (x - xs[before]) / (xs[next] - xs[before]);
  return ys[before] + share * (ys[next] - ys[before]);
}

/** Holds the place of the plot while its closes load. */
export function PricePlotRoom({ hasOutcomes }: { hasOutcomes: boolean }) {
  return <div css={styles.room(hasOutcomes ? HEIGHT.outcomes : HEIGHT.line)} />;
}

/**
 * The price of a stock up to now, and from there three straight lines to the
 * prices that the manager expects. The two parts have different time scales.
 * Dots mark the days that the fund traded or passed. The user reads a day of
 * the past as in `NavPlot`, and `onRead` receives it, with null when the
 * reading ends or is at the price now.
 */
export function PricePlot({
  line: loading,
  marks,
  now,
  written,
  today,
  read,
  onRead,
}: {
  line: Promise<PriceLine>;
  marks: readonly PriceMark[];
  /** The latest price that the page has. */
  now: PricePoint;
  /** Null when the manager wrote no prices for the stock. */
  written: WrittenScenarios | null;
  today: string;
  read: PriceReading | null;
  onRead: (reading: PriceReading | null) => void;
}) {
  const line = use(loading);
  const gradientId = useId();
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const { ref: rulerRef, width: labelSize } =
    useElementWidth<HTMLSpanElement>();
  const markNames = useMarkNames();
  const readingText = usePriceReadingText();
  const points = pricePoints(line, now);
  const { outcomes, by } = usePriceOutcomes(written, now, today);
  const texts = {
    title: t({ en: "The price of {symbol}", zh: "{symbol} 的价格" }).replace(
      "{symbol}",
      line.symbol,
    ),
    now: t({ en: "Now", zh: "现在" }),
    outcome: t({
      en: "{name}: {price}, {pct} from now, by {date}",
      zh: "{name}：{price}，比现在 {pct}，{date}前",
    }),
  };
  const locale = useLocale();
  const last = points.length - 1;
  const hasOutcomes = outcomes.length > 0;
  const height = hasOutcomes ? HEIGHT.outcomes : HEIGHT.line;

  const nowX = Math.max(hasOutcomes ? width * PAST : width - END, 0);
  const xs = points.map((_, index) => (last === 0 ? 1 : index / last) * nowX);
  const prices = [...points, ...outcomes].map(({ price }) => price);
  const least = Math.min(...prices);
  // A line that hardly moves looks flat.
  const span = Math.max(Math.max(...prices) - least, now.price * 0.04);
  const middle = (Math.max(...prices) + least) / 2;
  const yOf = (price: number) =>
    height / 2 - ((price - middle) / span) * (height - 2 * PAD);
  const ys = points.map(({ price }) => yOf(price));
  const nowY = ys[last];
  const outcomeYs = outcomes.map(({ price }) => yOf(price));
  const labelYs = spreadLabels(outcomeYs, { size: labelSize, length: height });
  const highY = outcomeYs.at(0) ?? nowY;
  const lowY = outcomeYs.at(-1) ?? nowY;

  const marked = marks.map(({ date, kind }) => {
    const index = points.findIndex((point) => point.date >= date);
    return { index: index < 0 ? last : index, date, kind };
  });
  const hasBuys = marks.some(({ kind }) => kind === "buy");
  const kindsAt = (index: number) => [
    ...new Set(
      marked.filter((mark) => mark.index === index).map(({ kind }) => kind),
    ),
  ];
  const legend = (["buy", "sell", "pass"] as const).filter((kind) =>
    marks.some((mark) => mark.kind === kind),
  );

  const readIndex = points.findIndex(
    ({ date }, index) => index < last && date === read?.date,
  );
  const active = readIndex < 0 ? null : readIndex;
  const readingOf = (index: number): PriceReading => ({
    ...points[index],
    marks: kindsAt(index),
  });

  const nowText = priceText(now.price);
  const nowLabelStart = Math.max(nowX - 2 * DOT - nowText.length * DIGIT, 0);
  const labelY = nowLabelY(
    nowY,
    [
      ...(last === 0 ? [] : [yAt(xs, ys, nowLabelStart)]),
      ...ys.filter((_, index) => xs[index] >= nowLabelStart),
    ],
    height,
  );
  const lineTone = (outcome: PriceOutcome) =>
    outcome.key === "base" ? styles.base : styles[toneOf(outcome.pct, 0)];
  const dateOf = (date: string) => displayDate(date, locale, "dayYear");

  if (last === 0 && !hasOutcomes) return null;
  return (
    <div css={[stack.tight, lineBleed.start, !hasOutcomes && lineBleed.end]}>
      <span ref={rulerRef} aria-hidden css={styles.ruler} />
      <div css={styles.drawing}>
        <ReadingBox
          ref={ref}
          width={width}
          height={height}
          title={texts.title}
          value={
            active === null
              ? `${texts.now} · ${formatMoney(now.price)}`
              : readingText(readingOf(active))
          }
          runsToEdges
          xs={xs}
          active={active}
          onActive={(index) => {
            onRead(index === null || index === last ? null : readingOf(index));
          }}
        >
          {hasOutcomes ? (
            <>
              <defs>
                {(["gain", "loss"] as const).map((side) => (
                  <linearGradient key={side} id={`${gradientId}${side}`}>
                    <stop offset="0" css={[styles.near, styles[side]]} />
                    <stop offset="1" css={[styles.far, styles[side]]} />
                  </linearGradient>
                ))}
              </defs>
              <path
                d={pathOf(
                  [nowX, width, width],
                  [nowY, Math.min(highY, nowY), Math.min(lowY, nowY)],
                )}
                fill={`url(#${gradientId}gain)`}
              />
              <path
                d={pathOf(
                  [nowX, width, width],
                  [nowY, Math.max(highY, nowY), Math.max(lowY, nowY)],
                )}
                fill={`url(#${gradientId}loss)`}
              />
              <line
                x1={nowX}
                x2={width}
                y1={nowY}
                y2={nowY}
                css={linePlot.hair}
              />
              {outcomes.map((outcome, index) => (
                <path
                  key={outcome.key}
                  d={pathOf([nowX, width], [nowY, outcomeYs[index]])}
                  css={[linePlot.line, lineTone(outcome)]}
                />
              ))}
              {outcomes.map((outcome, index) =>
                Math.abs(labelYs[index] - outcomeYs[index]) < DOT ? null : (
                  <path
                    key={outcome.key}
                    d={pathOf(
                      [width + 1, width + 7],
                      [outcomeYs[index], labelYs[index]],
                    )}
                    css={styles.leader}
                  />
                ),
              )}
            </>
          ) : null}
          <path d={pathOf(xs, ys)} css={[linePlot.line, styles.past]} />
          <circle cx={nowX} cy={nowY} r={DOT + 1.5} css={linePlot.dot} />
          {marked.map(({ index, date, kind }) => (
            <MarkShape
              key={`${kind}${date}`}
              kind={kind}
              hasBuys={hasBuys}
              x={xs[index]}
              y={ys[index]}
            />
          ))}
          {active === null ? null : (
            <>
              <line
                x1={xs[active]}
                x2={xs[active]}
                y1={0}
                y2={height}
                css={linePlot.crosshair}
              />
              <circle
                cx={xs[active]}
                cy={ys[active]}
                r={DOT}
                css={linePlot.dot}
              />
            </>
          )}
          <text
            x={nowX + (hasOutcomes ? -DOT : DOT)}
            y={labelY}
            textAnchor="end"
            css={[typeRole.bodySmall, typeModifier.numeric, styles.nowText]}
          >
            {nowText}
          </text>
        </ReadingBox>
        {hasOutcomes ? (
          <div
            aria-hidden
            css={[styles.labels, labelSize === 0 && styles.hidden]}
          >
            {outcomes.map((outcome, index) => (
              <span
                key={outcome.key}
                css={[
                  styles.label,
                  styles.labelAt(`${labelYs[index].toFixed(1)}px`),
                ]}
              >
                <Text
                  as="span"
                  look="label"
                  weight="semibold"
                  numeric
                  tone={
                    outcome.key === "base" ? "default" : toneOf(outcome.pct, 0)
                  }
                >
                  {priceText(outcome.price)}
                </Text>
                <Text as="span" look="caption" tone="muted" numeric>
                  {outcome.name}{" "}
                  {formatPercent(outcome.pct, { signed: true, digits: 0 })}
                </Text>
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div
        aria-hidden
        css={[
          typeRole.caption,
          styles.muted,
          styles.axis,
          styles.axisColumns(
            hasOutcomes
              ? `${String(Math.max(nowX - NOW_HALF, 0))}px ${String(NOW_HALF * 2)}px minmax(0, 1fr)`
              : "minmax(0, 1fr) auto",
          ),
          width === 0 && styles.hidden,
        ]}
      >
        <span css={[styles.legend, lineBleed.keepStart]}>
          {legend.map((kind) => (
            <span key={kind} css={row.inline}>
              <svg width={12} height={12} css={linePlot.svg}>
                <MarkShape kind={kind} hasBuys={hasBuys} x={6} y={6} />
              </svg>
              {markNames[kind]}
            </span>
          ))}
        </span>
        <span
          css={
            hasOutcomes ? styles.nowCell : [styles.endCell, lineBleed.keepEnd]
          }
        >
          {texts.now}
        </span>
        {by === null ? null : <span css={styles.endCell}>{by}</span>}
      </div>
      <ul css={a11y.srOnly}>
        {outcomes.map((outcome) => (
          <li key={outcome.key}>
            {texts.outcome
              .replace("{name}", outcome.name)
              .replace("{price}", formatMoney(outcome.price))
              .replace(
                "{pct}",
                formatPercent(outcome.pct, { signed: true, digits: 0 }),
              )
              .replace("{date}", dateOf(outcome.by))}
          </li>
        ))}
        {marks.map(({ date, kind }) => (
          <li key={`${kind}${date}`}>
            {markNames[kind]} · {dateOf(date)}
          </li>
        ))}
      </ul>
    </div>
  );
}
