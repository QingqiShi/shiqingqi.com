import * as stylex from "@stylexjs/stylex";
import { color } from "../../color.stylex.ts";
import { layer } from "../../tokens.stylex.ts";
import {
  splitViewDisplay,
  splitViewQueries,
} from "../navigation-split-view-layout.stylex.ts";
import { splitViewTokens } from "../navigation-split-view.stylex.ts";
import { tabViewTokens } from "../tab-view.stylex.ts";

/** @internal */
export const viewFrameStyles = stylex.create({
  // The view is as tall as its content, and the page scrolls it. Inside a
  // `TabView` below 34rem, the view goes under the floating tab bar, and each
  // column keeps its content above the bar. A view inside a column of another
  // view resets the displays to their defaults.
  view: {
    position: "relative",
    containerType: "inline-size",
    // `createPageScroll` sets the scroll and moves the pages with `top`. WebKit
    // anchors the scroll through both, and adds the move to the scroll.
    overflowAnchor: "none",
    [splitViewDisplay.stacked]: "none",
    [splitViewDisplay.unstacked]: "contents",
  },
  // These say whether the list is the first page of the stack at each width,
  // as the queries of `splitViewQueries` read it. Each view sets it, so that a
  // view inside the content of another does not inherit the other's value.
  sidebarBeside: {
    "--split-view-stacked": "0",
  },
  sidebarStacked: {
    "--split-view-stacked": "1",
  },
  // Beside the collapsed rail of a `TabView`, the view is a stack. From the
  // width at which the sidebar shows there, the content column keeps the
  // layout that it has beside the sidebar.
  contentBesideRail: {
    [splitViewDisplay.stacked]: {
      default: null,
      "@container (width >= 48rem)": "none",
    },
    [splitViewDisplay.unstacked]: {
      default: null,
      "@container (width >= 48rem)": "contents",
    },
  },
  // A view in a box that does not fill the screen is as tall as that box, and
  // each column scrolls in it.
  viewContained: {
    blockSize: "100dvh",
    maxBlockSize: "100%",
    overflowAnchor: "auto",
  },
  // Outside a `TabView`, a view with a list paints the sidebar fill itself.
  canvas: {
    backgroundColor: color.sidebar,
  },
  // The copies of the Shared elements fly over the columns.
  flights: {
    position: "absolute",
    inset: 0,
    zIndex: layer.raised,
    overflow: "clip",
    pointerEvents: "none",
  },
  // The columns lie side by side and reach the edges of the view.
  columns: {
    // The tab bar or the safe area below the columns.
    [splitViewTokens.columnInsetBlockEnd]: `max(${tabViewTokens.barClearance}, env(safe-area-inset-bottom))`,
    position: "relative",
    display: "flex",
    overflow: "clip",
  },
  columnsContained: {
    blockSize: "100%",
  },
  columnsWithoutBar: {
    [tabViewTokens.barClearance]: "0px",
  },
  // A custom property set in a container query goes into a cascade layer, and
  // one set without a condition does not. So these set a `splitViewDisplay`
  // property only in a container query, and the default comes from `view`.
  stackedBelowSidebar: {
    [splitViewDisplay.stacked]: {
      default: null,
      [splitViewQueries.noSidebarBeside]: "contents",
    },
    [splitViewDisplay.unstacked]: {
      default: null,
      [splitViewQueries.noSidebarBeside]: "none",
    },
  },
});
