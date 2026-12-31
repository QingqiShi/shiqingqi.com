import { clamp } from "./clamp.ts";
import { centerOfFocus, columnSlots, focusAt } from "./column-slots.ts";
import type { LensPlot } from "./types.ts";
import type { LensFocus } from "./types.ts";

/** The share of its column that a bar fills. */
export const BAR_SHARE = 0.6;

/** A chart with one bar for each day, side by side on a base line. */
export type BarsPlot = LensPlot & {
  /** The width of a column at rest. */
  pitch: number;
  /** The width of a bar at rest. */
  barWidth: number;
  /** The top edge of each bar. */
  tops: readonly number[];
};

export function barsPlot({
  width,
  top,
  bottom,
  start,
  tops,
}: Pick<BarsPlot, "width" | "top" | "bottom" | "start" | "tops">): BarsPlot {
  const count = tops.length;
  const pitch = width / count;
  const columns = { count, pitch };

  return {
    width,
    top,
    bottom,
    start,
    count,
    pitch,
    barWidth: Math.max(0.6, pitch * BAR_SHARE),
    tops,
    isTight: true,
    steps: { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 },
    placeAt: ({ x, y }) => ({ column: focusAt(columns, x), row: y }),
    restingPlaceAt: ({ x, y }) => ({ column: x / pitch - 0.5, row: y }),
    placeInPlot: ({ column, row }) => ({
      column: clamp(column, 0, count - 1),
      row: clamp(row, 0, bottom),
    }),
    placeOf: (index) => ({ column: index, row: (top + bottom) / 2 }),
    indexOf: ({ column }) => Math.round(column),
    pointOf: ({ column, row }) => ({
      x: centerOfFocus(columns, column),
      y: row,
    }),
  };
}

const REST: LensFocus = { column: 0, row: 0, swell: 0 };

/** Where each column of the chart is while the ones near the focus are grown. */
export function barSlots(plot: BarsPlot, focus: LensFocus = REST) {
  return columnSlots(plot, focus);
}

/** How long after the first bar each one comes in, in milliseconds. A long range comes in all at once. */
export const barDelay = (index: number, count: number) =>
  count > 60 ? 0 : index * 12;

/** The picked day and the ones beside it. The other bars are too narrow for a number. */
export const besideDay = (picked: number) => [picked - 1, picked, picked + 1];
