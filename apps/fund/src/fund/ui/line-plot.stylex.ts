import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";

/** The parts that every drawing of a line over days shares. */
export const linePlot = stylex.create({
  svg: { display: "block", overflow: "visible" },
  line: {
    fill: "none",
    strokeWidth: 2,
    strokeLinejoin: "round",
    strokeLinecap: "round",
  },
  hair: {
    stroke: color.border,
    strokeWidth: 1,
    shapeRendering: "crispEdges",
  },
  /** Stands at the day that the user reads. */
  crosshair: {
    stroke: color.mutedForeground,
    strokeWidth: 1,
    shapeRendering: "crispEdges",
  },
  dot: { fill: color.primary, stroke: color.background, strokeWidth: 2 },
});
