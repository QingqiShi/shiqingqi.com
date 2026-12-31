import { unit } from "@tuja/ui/motion/mix";
import { centerOf, type HeatmapPlot } from "#src/pet/heatmap-grid.ts";
import { lensCells } from "#src/pet/lens-cells.ts";
import type { LensCell } from "#src/pet/types.ts";
import type { LensPainter } from "./create-day-lens.ts";
import { transformOf } from "./transform-of.ts";

/** A cell at least this large is a target of its own while the lens is open. */
const TARGET_SIZE = 14;

/** Grows the cells of a heatmap in place. Today's ring stays on its cell, and a second ring marks the picked one. */
export function createHeatmapPainter(
  marks: SVGGElement,
): LensPainter<HeatmapPlot> {
  const cells = () => marks.querySelectorAll<SVGElement>("[data-cells] > *");
  const today = marks.querySelector<SVGElement>("[data-today]");
  const ring = marks.querySelector<SVGElement>("[data-ring]");
  let drawn: LensCell[] = [];

  return {
    paint(plot, focus, picked, pull) {
      const { grid } = plot;
      drawn = lensCells(grid, focus);
      const move = (element: SVGElement, index: number) => {
        const { x, y, size } = drawn[index];
        const rest = centerOf(grid, plot.placeOf(index));
        element.style.transform = transformOf(
          { x: x - rest.x, y: y - rest.y },
          size / grid.cell,
        );
      };
      for (const [i, element] of cells().entries()) move(element, i);
      if (today !== null) move(today, grid.count - 1);

      const source = drawn[picked];
      if (ring !== null) {
        ring.style.opacity = String(unit(focus.swell) * unit(1 - pull * 2));
        ring.style.transform = transformOf(source, source.size + 4);
      }
      // The column of the picked day reaches highest.
      const highest = drawn[picked - plot.placeOf(picked).row];

      return {
        source,
        top: highest.y - highest.size / 2,
        figureAt: (index) => drawn[index],
      };
    },
    grownAt(plot, { x, y }) {
      const index = drawn.findIndex(
        (cell) =>
          cell.size > TARGET_SIZE &&
          Math.max(Math.abs(cell.x - x), Math.abs(cell.y - y)) <
            cell.size / 2 + 3,
      );

      return index < 0 ? null : plot.placeOf(index);
    },
    clear() {
      for (const cell of cells()) cell.style.removeProperty("transform");
      today?.style.removeProperty("transform");
      if (ring !== null) ring.style.opacity = "0";
    },
  };
}
