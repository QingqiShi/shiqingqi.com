import * as stylex from "@stylexjs/stylex";

/**
 * The size of the box an open menu is placed against, in px: the trigger, or
 * the bar of a menu in `"sheet"` position.
 *
 * @internal
 */
export const menuAnchorTokens = stylex.defineVars({
  inlineSize: "0px",
  blockSize: "0px",
});
