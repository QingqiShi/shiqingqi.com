import { barSlots, type BarsPlot, barsPlot } from "./bars-plot.ts";
import type { Slot } from "./column-slots.ts";
import { fillTemplate } from "./fill-template.ts";
import { formatTokens, formatUsd } from "./format-tokens.ts";
import { dayNumber } from "./local-time.ts";
import { readingOf } from "./reading-of.ts";
import { n, svg } from "./svg.ts";
import type { LensReading } from "./types.ts";
import type { PetCopy, UsageDay } from "./types.ts";

export const TREND_HEIGHT = 84;
/** The room over the bars for the peak and the average. */
const TREND_TOP = 18;

function movingAverage(values: readonly number[]) {
  return values.map((_, i) => {
    const win = values.slice(Math.max(0, i - 6), i + 1);
    return win.reduce((a, b) => a + b, 0) / win.length;
  });
}

export function trendStats(values: readonly number[]) {
  return {
    peak: Math.max(0, ...values),
    average: movingAverage(values).at(-1) ?? 0,
  };
}

/** The tokens of each day, and the height of the 7-day average over it. */
export type TrendPlot = BarsPlot & { averages: readonly number[] };

export function trendPlot(width: number, days: readonly UsageDay[]): TrendPlot {
  const values = days.map((d) => d.tokens);
  const max = Math.max(1, ...values);
  const yOf = (value: number) =>
    TREND_HEIGHT - (value / max) * (TREND_HEIGHT - TREND_TOP);

  return {
    ...barsPlot({
      width,
      top: TREND_TOP,
      bottom: TREND_HEIGHT,
      start: dayNumber(days[0].day),
      tops: values.map(yOf),
    }),
    averages: movingAverage(values).map(yOf),
  };
}

/** The line of the average through the middle of the columns, and the area under it. */
export function trendPaths(
  { averages, bottom }: TrendPlot,
  slots: readonly Slot[],
) {
  const points = averages.map((y, i) => svg`${n(slots[i].center)},${n(y)}`);
  const line = `M${points.join(" L")}`;
  const [first, last] = [slots[0], slots[slots.length - 1]];

  return {
    line,
    area: svg`${line} L${n(last.center)},${bottom} L${n(first.center)},${bottom}Z`,
  };
}

export const restingTrendPaths = (plot: TrendPlot) =>
  trendPaths(plot, barSlots(plot));

export function trendReadings(
  days: readonly UsageDay[],
  copy: PetCopy,
): LensReading[] {
  const averages = movingAverage(days.map((d) => d.tokens));

  return days.map(({ day, tokens, costUsd }, i) => {
    const figure = formatTokens(tokens);
    const average = fillTemplate(copy.trend.dayAverage, {
      value: formatTokens(averages[i]),
    });

    return readingOf(
      dayNumber(day),
      {
        figure,
        note: costUsd > 0 ? `${formatUsd(costUsd)} · ${average}` : average,
        said: fillTemplate(copy.heatmap.tokens, { n: figure }),
      },
      copy,
    );
  });
}
