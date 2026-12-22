import type { PassedStock } from "../views/load-research.ts";
import { formatPoints } from "./format-percent.ts";

/** The room, in rem, for one letter of a figure, and between a bar and its figure. */
const LETTER = 0.5625;
export const FIGURE_GAP = 0.5;
/** The room, in rem, for the word over a side and for half of the index's name. */
const SIDE_HEAD = 4.5;

/** How far a stock is from the index, in points: `+7.8`. */
export function pointsText(aheadPct: number | null): string {
  return aheadPct === null ? "—" : formatPoints(aheadPct, { signed: true });
}

function roomFor(points: readonly (number | null)[]): number {
  if (points.length === 0) return 0;
  const letters = Math.max(...points.map((value) => pointsText(value).length));
  return letters * LETTER + FIGURE_GAP;
}

/**
 * The scale of a drawing whose bars run from the index to both sides, as CSS
 * lengths in the width of the drawing: where the index stands, and how long
 * one point is. The longest bar on each side leaves room for its figure, and
 * a side with a bar leaves room for the word over it.
 */
export function passedScale(passed: readonly Pick<PassedStock, "aheadPct">[]): {
  index: string;
  point: string;
} {
  const points = passed.map(({ aheadPct }) => aheadPct);
  const least = -Math.min(0, ...points.map((value) => value ?? 0));
  const most = Math.max(0, ...points.map((value) => value ?? 0));
  const start = roomFor(points.filter((value) => (value ?? 0) < 0));
  const end = roomFor(points.filter((value) => (value ?? 0) >= 0));
  const share = least + most === 0 ? 0 : least / (least + most);
  const first = least === 0 ? 0 : Math.max(start, SIDE_HEAD);
  const last = most === 0 ? end : Math.max(end, SIDE_HEAD);
  const rem = (length: number) => `${String(length)}rem`;
  const index = `clamp(${rem(first)}, ${rem(start)} + (100% - ${rem(start + end)}) * ${share.toFixed(4)}, 100% - ${rem(last)})`;
  const lengths = [
    ...(least === 0 ? [] : [`(${index} - ${rem(start)}) / ${String(least)}`]),
    ...(most === 0
      ? []
      : [`(100% - ${index} - ${rem(end)}) / ${String(most)}`]),
  ];
  return {
    index,
    point: lengths.length === 0 ? "0px" : `min(${lengths.join(", ")})`,
  };
}
