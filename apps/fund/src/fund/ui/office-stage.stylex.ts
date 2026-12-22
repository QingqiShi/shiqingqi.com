import * as stylex from "@stylexjs/stylex";

export const officeStage = stylex.defineConsts({
  /** Where the office is a picture in the page column. Below it, the office spans the screen and its wall runs up to the top. */
  framed: "@container (width >= 30rem)",
  /** How far the tail of the bubble stands out over the bubble. */
  tail: ".5rem",
});

/** What the stage tells the bubble in it. */
export const officeStageTokens = stylex.defineVars({
  /** Where the manager sits, from the start edge of the box that holds the bubble. */
  managerX: "50%",
});
