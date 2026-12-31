import { mix, unit } from "@tuja/ui/motion/mix";
import { clamp } from "./clamp.ts";
import type { LensFocus } from "./types.ts";

/** The room that the focused column takes when it is fully grown. */
export const FOCUS_ROOM = 38;
/** How far a column at the edge of the page can shrink to make room. */
const LEAST_SQUEEZE = 0.32;
/** How many columns away from the focus the growth reaches. */
const COLUMN_SPREAD = 1.25;

/** Where a column or a row is, and the room that it takes. */
export type Slot = { center: number; size: number };

export const bell = (distance: number, spread: number) =>
  Math.exp((-distance * distance) / (2 * spread * spread));
const total = (sizes: readonly number[]) =>
  sizes.reduce((sum, size) => sum + size, 0);

/** The share of the full growth that a column takes. */
export const growthOf = (column: number, focus: LensFocus) =>
  bell(column - focus.column, COLUMN_SPREAD) * focus.swell;

/** The value at `at` between two entries of a list. */
export function between(values: readonly number[], at: number) {
  const low = Math.min(Math.floor(at), values.length - 1);
  const high = Math.min(low + 1, values.length - 1);

  return mix(values[low], values[high], at - low);
}

/** Puts parts of these sizes next to each other. */
export function stackSlots(sizes: readonly number[], from: number): Slot[] {
  let end = from;

  return sizes.map((size) => {
    end += size;

    return { center: end - size / 2, size };
  });
}

/** The centre of the part at `at` when parts of these sizes start at 0. */
export function middleOf(sizes: readonly number[], at: number) {
  return between(
    stackSlots(sizes, 0).map((slot) => slot.center),
    at,
  );
}

type Columns = { count: number; pitch: number };

/**
 * The columns near the focus grow and the far ones shrink, so the chart keeps
 * its width. Each side shrinks by its own factor, which keeps the focused
 * column under the finger. Near an edge, too few columns are left on that
 * side to shrink, so there the focus moves inward instead.
 */
export function columnSlots(
  { count, pitch }: Columns,
  focus: LensFocus,
  /** Where the first column starts. */
  from = 0,
): Slot[] {
  const columns = Array.from({ length: count }, (_, c) => c);
  if (pitch >= FOCUS_ROOM)
    return stackSlots(
      columns.map(() => pitch),
      from,
    );
  const at = clamp(focus.column, 0, count - 1);
  const growth = columns.map((c) => (FOCUS_ROOM - pitch) * growthOf(c, focus));
  const right = columns.map((c) => pitch / (1 + Math.exp(-(c - at) * 3)));
  const left = right.map((part) => pitch - part);
  const room = count * pitch - total(growth);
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
    from,
  );
}

/** The room from the middle of a fully grown focus to the edge, with this many columns between them that have shrunk all they can. */
function roomToEdge(pitch: number, columns: number) {
  let room = FOCUS_ROOM / 2;
  for (let c = 1; c < columns + 1; c++) {
    const size =
      (FOCUS_ROOM - pitch) * bell(c, COLUMN_SPREAD) + pitch * LEAST_SQUEEZE;
    room += size * Math.min(1, columns + 1 - c);
  }

  return room;
}

/** Where the middle of a fully grown focus is: the place of the column at rest, or further in near an edge. */
export function centerOfFocus({ count, pitch }: Columns, column: number) {
  const rest = (column + 0.5) * pitch;
  if (pitch >= FOCUS_ROOM) return rest;

  return clamp(
    rest,
    roomToEdge(pitch, column),
    count * pitch - roomToEdge(pitch, count - 1 - column),
  );
}

/** The column whose fully grown middle is at `x`, so that a finger near an edge picks the day that it sees there. */
export function focusAt(columns: Columns, x: number) {
  let low = 0;
  let high = columns.count - 1;
  while (high - low > 0.01) {
    const middle = (low + high) / 2;
    if (centerOfFocus(columns, middle) < x) low = middle;
    else high = middle;
  }

  return (low + high) / 2;
}
