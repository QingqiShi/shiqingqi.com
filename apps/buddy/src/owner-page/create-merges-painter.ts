import { mix, unit } from "@tuja/ui/motion/mix";
import { growthOf } from "#src/pet/column-slots.ts";
import { drawingInk } from "#src/pet/drawing-ink.stylex.ts";
import { DOT_Y, type MergesPlot } from "#src/pet/merges-plot.ts";
import { createBarsPainter } from "./create-bars-painter.ts";
import { transformOf } from "./transform-of.ts";

/** The radius of a dot that is grown enough to hold its number. */
const BEAD_RADIUS = 10;
/** The room for a number that fits such a dot. */
const BEAD_ROOM = 28;
/** The least size of the mark that the drop comes from, for a day without a dot. */
const LEAST_SOURCE = 6;

/** Grows the dots near the focus into beads that hold the number of pull requests. */
export function createMergesPainter(marks: SVGGElement) {
  const dots = () => marks.querySelectorAll<SVGElement>("[data-dots] > *");
  const pickedColumn = marks.querySelector<SVGElement>("[data-picked]");
  let pickedBar: SVGElement | null = null;

  return createBarsPainter<MergesPlot>(marks, {
    paint({ plot, slots, bars, focus, picked, open, pull }) {
      const radii = plot.dots.map((rest, i) =>
        rest === 0 ? 0 : mix(rest, BEAD_RADIUS, growthOf(i, focus)),
      );
      for (const [i, dot] of dots().entries()) {
        const rest = plot.dots[i];
        if (rest === 0) continue;
        dot.style.transform = transformOf(
          { x: slots[i].center - (i + 0.5) * plot.pitch, y: 0 },
          radii[i] / rest,
        );
      }
      if (pickedColumn !== null) {
        // Grown marks show which day is picked without it.
        pickedColumn.style.opacity = String(open * (1 - unit(focus.swell)));
        pickedColumn.setAttribute("x", String(picked * plot.pitch));
      }
      if (pickedBar !== bars[picked])
        pickedBar?.style.removeProperty("opacity");
      pickedBar = bars[picked];
      // The neck of the drop runs over the picked bar, so that bar steps aside until the drop falls back.
      const rest = picked === plot.count - 1 ? 1 : drawingInk.barOpacity;
      pickedBar.style.opacity = String(
        mix(rest, 1, open) * unit(1 - pull * 1.5),
      );

      return {
        source: {
          x: slots[picked].center,
          y: DOT_Y,
          size: Math.max(LEAST_SOURCE, radii[picked] * 2),
          corner: 0.5,
        },
        figureAt: (index) => ({
          x: slots[index].center,
          y: DOT_Y,
          size: growthOf(index, focus) * BEAD_ROOM,
        }),
      };
    },
    clear() {
      for (const dot of dots()) dot.style.removeProperty("transform");
      pickedBar?.style.removeProperty("opacity");
      pickedBar = null;
      if (pickedColumn !== null) pickedColumn.style.opacity = "0";
    },
  });
}
