import * as stylex from "@stylexjs/stylex";
import { color } from "../../color.stylex.ts";
import { tabViewWidth } from "../../primitives/view-width.stylex.ts";
import { border, layer } from "../../tokens.stylex.ts";
import { splitViewQueries } from "../navigation-split-view-layout.stylex.ts";

const CORNER_RADIUS = border.radius_3;

// A column beside the sidebar fill has round corners on that side. The page
// scrolls the column, so a corner of the column itself would scroll away.
// Thus a small box sticks to each of the two corners of the screen that the
// column covers, and paints the sidebar fill outside the curve.
/** @internal */
export const cornerStyles = stylex.create({
  // The box that sticks has no height, so it takes no room in the column, and
  // it is narrow, so it stays clear of the point at the top centre that iOS
  // Safari samples for the status bar colour.
  anchor: {
    position: "sticky",
    zIndex: layer.raised,
    flexShrink: 0,
    alignSelf: "flex-start",
    inlineSize: CORNER_RADIUS,
    blockSize: 0,
    pointerEvents: "none",
  },
  blockStart: {
    insetBlockStart: 0,
  },
  blockEnd: {
    insetBlockEnd: 0,
  },
  // The spread shadow of the round box fills the square around the curve.
  curve: {
    position: "absolute",
    insetInlineStart: 0,
    inlineSize: CORNER_RADIUS,
    blockSize: CORNER_RADIUS,
    overflow: "clip",
    "::before": {
      content: "''",
      position: "absolute",
      inset: 0,
      boxShadow: `0 0 0 ${CORNER_RADIUS} ${color.sidebar}`,
    },
  },
  curveBlockStart: {
    insetBlockStart: 0,
    "::before": {
      borderStartStartRadius: CORNER_RADIUS,
      cornerShape: "squircle",
    },
  },
  curveBlockEnd: {
    insetBlockEnd: 0,
    "::before": {
      borderEndStartRadius: CORNER_RADIUS,
      cornerShape: "squircle",
    },
  },
  // In a `TabView`, the rail or the sidebar is beside the content from 34rem.
  besideRail: {
    display: { default: "none", [tabViewWidth.fromRail]: "block" },
  },
  // The list is a page beside the rail only where the rail of icons shows.
  pageBesideRail: {
    display: { default: "none", [tabViewWidth.rail]: "block" },
  },
  // Outside a `TabView`, only the sidebar of the view is beside the content.
  besideSidebar: {
    display: {
      default: "none",
      [splitViewQueries.contentBesideSidebar]: "block",
    },
  },
});
