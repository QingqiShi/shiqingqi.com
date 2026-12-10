import * as stylex from "@stylexjs/stylex";

/**
 * The room that a shell's floating header controls cover at the top of the
 * page. The shells set it, and it is `0px` outside a shell. Sticky chrome,
 * such as `StickyControls` or a filter bar, sticks below `clearance`, and an
 * anchor target uses it as its scroll margin.
 */
export const headerControlsTokens = stylex.defineVars({
  /** The strip from the top of the screen to the bottom of the header controls. */
  clearance: "0px",
});
