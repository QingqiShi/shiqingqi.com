import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";

/** The box that every map of the trip fills, also before the map is there. */
export const mapBox = stylex.create({
  base: {
    inlineSize: "100%",
    aspectRatio: "16 / 10",
    maxBlockSize: "28rem",
    backgroundColor: color.muted,
  },
  canvas: {
    position: "relative",
    overflow: "hidden",
  },
});
