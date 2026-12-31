import { mix, unit } from "@tuja/ui/motion/mix";
import { clamp } from "./clamp.ts";
import {
  CELL_SHARE,
  HEAT_WEEKS,
  type HeatmapGrid,
  type Place,
  type Point,
} from "./heatmap-grid.ts";

/** The room that the focused cell takes when it is fully grown. */
const FOCUS_ROOM = 38;
/** How far a column at the edge of the page can shrink to make room. */
const LEAST_SQUEEZE = 0.32;

export type LensFocus = Place & {
  /** 0 while the grid rests and 1 when the cells are fully grown. */
  swell: number;
};

/** The centre and the size of a cell. */
export type LensCell = Point & { size: number };

type Slot = { center: number; size: number };

const bell = (distance: number, spread: number) =>
  Math.exp((-distance * distance) / (2 * spread * spread));
const total = (sizes: readonly number[]) =>
  sizes.reduce((sum, size) => sum + size, 0);

/** The value at `at` between two entries of a list. */
function between(values: readonly number[], at: number) {
  const low = Math.min(Math.floor(at), values.length - 1);
  const high = Math.min(low + 1, values.length - 1);

  return mix(values[low], values[high], at - low);
}

/** Puts parts of these sizes next to each other. */
function stackSlots(sizes: readonly number[], from: number): Slot[] {
  let end = from;

  return sizes.map((size) => {
    end += size;

    return { center: end - size / 2, size };
  });
}

/** The centre of the part at `at` when parts of these sizes start at 0. */
function middleOf(sizes: readonly number[], at: number) {
  return between(
    stackSlots(sizes, 0).map((slot) => slot.center),
    at,
  );
}

/**
 * The columns near the focus grow and the far ones shrink, so the grid keeps
 * its width. Each side shrinks by its own factor, which keeps the focused
 * column under the finger. Near an edge, too few columns are left on that
 * side to shrink, so there the focus moves inward instead.
 */
function columnSlots(grid: HeatmapGrid, focus: LensFocus): Slot[] {
  const { pitch } = grid;
  const at = clamp(focus.column, 0, HEAT_WEEKS - 1);
  const columns = Array.from({ length: HEAT_WEEKS }, (_, c) => c);
  const growth = columns.map(
    (c) => (FOCUS_ROOM - pitch) * bell(c - focus.column, 1.25) * focus.swell,
  );
  const right = columns.map((c) => pitch / (1 + Math.exp(-(c - at) * 3)));
  const left = right.map((part) => pitch - part);
  const room = HEAT_WEEKS * pitch - total(growth);
  const place = (at + 0.5) * pitch - middleOf(growth, at);
  const [leftSum, rightSum] = [total(left), total(right)];
  const [leftMid, rightMid] = [middleOf(left, at), middleOf(right, at)];
  const det = leftSum * rightMid - rightSum * leftMid;
  const least = 1 - (1 - LEAST_SQUEEZE) * unit(focus.swell);
  let leftFactor = (room * rightMid - rightSum * place) / det;
  let rightFactor = (leftSum * place - room * leftMid) / det;
  if (rightFactor < least) {
    rightFactor = least;
    leftFactor = (room - rightSum * least) / leftSum;
  } else if (leftFactor < least) {
    leftFactor = least;
    rightFactor = (room - leftSum * least) / rightSum;
  }

  return stackSlots(
    columns.map(
      (c) => growth[c] + left[c] * leftFactor + right[c] * rightFactor,
    ),
    (grid.cell - pitch) / 2,
  );
}

/** The rows of a column that takes `share` of the growth. The focused row stays where it is, and pushes the others away. */
function rowSlots(grid: HeatmapGrid, focus: LensFocus, share: number): Slot[] {
  const { pitch } = grid;
  const at = clamp(focus.row, 0, 6);
  const sizes = Array.from(
    { length: 7 },
    (_, r) =>
      pitch +
      (FOCUS_ROOM - pitch) *
        (0.1 + 0.9 * bell(r - focus.row, 1.15)) *
        focus.swell *
        share,
  );
  const top = grid.top + (grid.cell - pitch) / 2;

  return stackSlots(sizes, top + (at + 0.5) * pitch - middleOf(sizes, at));
}

/**
 * Where each cell of the grid is while the cells near the focus are grown.
 * The cells of a column stay in one line, and no two cells overlap.
 */
export function lensCells(grid: HeatmapGrid, focus: LensFocus): LensCell[] {
  const cells: LensCell[] = [];
  for (const [c, column] of columnSlots(grid, focus).entries()) {
    const rows = rowSlots(grid, focus, bell(c - focus.column, 1.6));
    for (const row of rows) {
      if (cells.length === grid.count) break;
      cells.push({
        x: column.center,
        y: row.center,
        size: Math.min(column.size, row.size) * CELL_SHARE,
      });
    }
  }

  return cells;
}
