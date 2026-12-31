import { clamp } from "./clamp.ts";
import {
  bell,
  columnSlots,
  FOCUS_ROOM,
  middleOf,
  type Slot,
  stackSlots,
} from "./column-slots.ts";
import { CELL_SHARE, HEAT_WEEKS, type HeatmapGrid } from "./heatmap-grid.ts";
import type { LensCell, LensFocus } from "./types.ts";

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
  const { pitch, cell } = grid;
  const columns = columnSlots(
    { count: HEAT_WEEKS, pitch },
    focus,
    (cell - pitch) / 2,
  );
  const cells: LensCell[] = [];
  for (const [c, column] of columns.entries()) {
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
