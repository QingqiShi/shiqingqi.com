import * as stylex from "@stylexjs/stylex";

/**
 * The sizes of a `SideColumnLayout`. Set them on the layout with `css`. The
 * column shows only when the layout is at least as wide as both together.
 * Keep `mainMinInlineSize` at least as large as `inlineSize`, so that the
 * column never reaches the middle of the screen.
 */
export const sideColumnTokens = stylex.defineVars({
  /** The width of the column. */
  inlineSize: "24rem",
  /** The minimum width of the main content beside the column. */
  mainMinInlineSize: "40rem",
});
