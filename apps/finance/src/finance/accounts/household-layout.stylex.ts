import * as stylex from "@stylexjs/stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";

/** Where the column is wide enough to put the cards in a column beside the trend. */
const BESIDE = "@container (min-width: 64rem)";

export const householdLayout = stylex.create({
  body: {
    display: "flex",
    flexDirection: { default: "column", [BESIDE]: "row" },
    flexGrow: 1,
    gap: { default: rhythm.group, [BESIDE]: rhythm.item },
  },
  // Beside the trend, the column takes its height from the trend and the
  // list of movers fills it, so the content must not set the column's height.
  cards: {
    display: "flex",
    flexDirection: { default: "row", [BESIDE]: "column" },
    flexWrap: { default: "wrap", [BESIDE]: "nowrap" },
    alignItems: { default: "flex-start", [BESIDE]: "stretch" },
    flexShrink: 0,
    inlineSize: { default: "auto", [BESIDE]: "24rem" },
    contain: { default: null, [BESIDE]: "size" },
    gap: rhythm.item,
  },
  narrowCard: {
    flexGrow: { default: 2, [BESIDE]: 0 },
    flexBasis: { default: 0, [BESIDE]: "auto" },
    minInlineSize: "min(100%, 18rem)",
  },
  // The movers' bars need the width, so this card moves below "Needs a look"
  // before the bars get short.
  wideCard: {
    flexGrow: { default: 3, [BESIDE]: 1 },
    flexBasis: { default: 0, [BESIDE]: "auto" },
    minInlineSize: "min(100%, 22rem)",
  },
});
