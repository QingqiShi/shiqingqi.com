import * as stylex from "@stylexjs/stylex";

const TWO_COLUMNS = "@container (min-width: 52rem)";

/** The layout of a report's sections. The report is the container: one column, and two once it is 52rem wide. */
export const reportColumns = stylex.create({
  base: {
    display: { default: "flex", [TWO_COLUMNS]: "grid" },
    flexDirection: "column",
    gridTemplateColumns: {
      default: null,
      [TWO_COLUMNS]: "minmax(0, 6fr) minmax(0, 5fr)",
    },
    alignItems: { default: null, [TWO_COLUMNS]: "start" },
  },
  // The done section sits in a different place in each layout, so the page
  // renders it twice and shows one copy. A copy with `display: none` is out of
  // the focus order and the accessibility tree. CSS `order` would move only
  // the box, so focus would follow a different order than the eye.
  onlyWide: {
    display: { default: "none", [TWO_COLUMNS]: "contents" },
  },
  onlyNarrow: {
    display: { default: "contents", [TWO_COLUMNS]: "none" },
  },
});
