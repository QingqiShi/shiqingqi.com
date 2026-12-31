import { px } from "@tuja/ui/motion/px";
import { barSlots, type BarsPlot } from "#src/pet/bars-plot.ts";
import type { Slot } from "#src/pet/column-slots.ts";
import type { LensFocus } from "#src/pet/types.ts";
import type { LensPainter, PaintedMarks } from "./create-day-lens.ts";
import { transformOf } from "./transform-of.ts";

/** A column at least this wide is a target of its own while the lens is open. */
const TARGET_SIZE = 14;
/** The room for a number over the highest bar. */
const FIGURE_ROOM = 14;

export type BarsFrame<Plot extends BarsPlot> = {
  plot: Plot;
  /** The columns, with the ones near the focus grown. */
  slots: readonly Slot[];
  bars: NodeListOf<SVGElement>;
  focus: LensFocus;
  picked: number;
  /** 1 while the drop hangs over the finger. */
  pull: number;
};

/** What one bar chart moves apart from its bars. */
type OwnMarks<Plot extends BarsPlot> = {
  paint: (frame: BarsFrame<Plot>) => Omit<PaintedMarks, "top">;
  clear: (plot: Plot | null) => void;
};

/** Widens the bars near the focus in place. Their heights say how much the days had, so these never change. */
export function createBarsPainter<Plot extends BarsPlot>(
  marks: SVGGElement,
  own: OwnMarks<Plot>,
): LensPainter<Plot> {
  const drawnBars = () => marks.querySelectorAll<SVGElement>("[data-bars] > *");
  const today = marks.querySelector<SVGElement>("[data-today]");
  let slots: Slot[] = [];

  return {
    paint(plot, focus, picked, pull) {
      slots = barSlots(plot, focus);
      const shiftOf = (index: number) =>
        slots[index].center - (index + 0.5) * plot.pitch;
      const bars = drawnBars();
      for (const [i, element] of bars.entries()) {
        element.style.transform = transformOf(
          { x: shiftOf(i), y: 0 },
          slots[i].size / plot.pitch,
          1,
        );
      }
      if (today !== null)
        today.style.transform = `translateX(${px(shiftOf(plot.count - 1))})`;

      return {
        ...own.paint({ plot, slots, bars, focus, picked, pull }),
        top: plot.top - FIGURE_ROOM,
      };
    },
    grownAt(_, { x, y }) {
      const index = slots.findIndex(
        ({ center, size }) =>
          size > TARGET_SIZE && Math.abs(center - x) < size / 2,
      );

      return index < 0 ? null : { column: index, row: y };
    },
    clear(plot) {
      for (const bar of drawnBars()) bar.style.removeProperty("transform");
      today?.style.removeProperty("transform");
      own.clear(plot);
    },
  };
}
