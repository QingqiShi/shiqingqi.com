import * as stylex from "@stylexjs/stylex";

/** Where the S&P 500 stands in the drawing of the stocks passed on, and the length of one percentage point. The drawing sets them for all its rows, so that they share one scale. */
export const passedChart = stylex.defineVars({
  index: "50%",
  point: "0px",
});
