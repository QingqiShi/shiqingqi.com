import * as stylex from "@stylexjs/stylex";

/** What the charts share with the drawings that are SVG strings, and with the code that moves them. */
export const drawingInk = stylex.defineConsts({
  label: "light-dark(#8a8780,#7a776f)",
  track: "light-dark(rgba(0,0,0,0.07),rgba(255,255,255,0.08))",
  /** How visible the bar of an ordinary day is. The bar of today and the picked one are fully visible. */
  barOpacity: 0.7,
});
