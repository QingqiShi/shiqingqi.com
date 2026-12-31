import { unit } from "@tuja/ui/motion/mix";
import { px } from "@tuja/ui/motion/px";
import { BAR_SHARE } from "#src/pet/bars-plot.ts";
import { clamp } from "#src/pet/clamp.ts";
import { between } from "#src/pet/column-slots.ts";
import {
  restingTrendPaths,
  trendPaths,
  type TrendPlot,
} from "#src/pet/trend-plot.ts";
import { createBarsPainter } from "./create-bars-painter.ts";

/** The least size of the mark that the drop comes from, so that its neck still shows over a low bar. */
const LEAST_SOURCE = 8;
/** How far over its bar a number stands. */
const FIGURE_GAP = 8;

/** Lights the picked bar, and slides a bead along the line of the average to it. */
export function createTrendPainter(marks: SVGGElement) {
  const area = marks.querySelector("[data-area]");
  const lines = marks.querySelectorAll("[data-line]");
  const pickedBar = marks.querySelector<SVGElement>("[data-picked]");
  const bead = marks.querySelector<SVGElement>("[data-bead]");

  function drawPaths(paths: ReturnType<typeof trendPaths>) {
    area?.setAttribute("d", paths.area);
    for (const line of lines) line.setAttribute("d", paths.line);
  }

  return createBarsPainter<TrendPlot>(marks, {
    paint({ plot, slots, focus, picked }) {
      drawPaths(trendPaths(plot, slots));
      const open = String(unit(focus.swell));
      const { center, size } = slots[picked];
      const barTop = plot.tops[picked];
      const width = size * BAR_SHARE;
      if (pickedBar !== null) {
        pickedBar.style.opacity = open;
        pickedBar.setAttribute("x", String(center - width / 2));
        pickedBar.setAttribute("y", String(barTop));
        pickedBar.setAttribute("width", String(width));
        pickedBar.setAttribute("height", String(plot.bottom - barTop));
      }
      if (bead !== null) {
        const at = clamp(focus.column, 0, plot.count - 1);
        const x = between(
          slots.map((slot) => slot.center),
          at,
        );
        bead.style.opacity = open;
        bead.style.transform = `translate(${px(x)}, ${px(between(plot.averages, at))})`;
      }
      const sourceSize = clamp(
        plot.bottom - barTop,
        LEAST_SOURCE,
        Math.max(LEAST_SOURCE, width),
      );

      return {
        source: {
          x: center,
          y: Math.min(barTop, plot.bottom - sourceSize) + sourceSize / 2,
          size: sourceSize,
        },
        figureAt: (index) => ({
          x: slots[index].center,
          y: plot.tops[index] - FIGURE_GAP,
          size: slots[index].size,
        }),
      };
    },
    clear(plot) {
      if (plot !== null) drawPaths(restingTrendPaths(plot));
      for (const mark of [pickedBar, bead]) {
        if (mark !== null) mark.style.opacity = "0";
      }
    },
  });
}
