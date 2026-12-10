import * as stylex from "@stylexjs/stylex";
import { navListTokens } from "../actions/nav-list.stylex.ts";
import { splitViewQueries } from "./navigation-split-view-layout.stylex.ts";

/**
 * The sizes of a `NavigationSplitView`. The view sets `columnInsetBlockEnd` on
 * each column. It is the strip at the bottom of the column that the content
 * keeps clear of: the floating tab bar of a `TabView` below 34rem, or else the
 * safe area. A sticky footer in a column sticks above it, with its own gap.
 * Outside a column it is 0.
 */
export const splitViewTokens = stylex.defineVars({
  columnInsetBlockEnd: "0px",
  /**
   * The width of the sidebar when it shows beside the content. The view width
   * at which the sidebar moves beside the content does not depend on this
   * value. Outside a `TabView`, set it on the view with `css`. In a `TabView`,
   * it is `tabViewTokens.sidebarInlineSize`.
   */
  sidebarInlineSize: "17.5rem",
});

/**
 * For a `node` of a sidebar that is not a `NavList`, such as a headline, a
 * line of buttons or a plain `List`. Beside the content, the sidebar has two
 * inline edges: the fill of a row starts at the box edge, and its text starts
 * one row inset after it. `text` puts the node on the text edge there, so that
 * its text lines up with the labels of the destinations above it, and the
 * plates of a plain `List` in it reach back to the box edge. When the sidebar
 * is a page, the node keeps the page's gutter.
 */
export const sidebarEdge = stylex.create({
  text: {
    paddingInline: {
      default: 0,
      [splitViewQueries.contentBesideSidebar]: navListTokens.rowInset,
    },
  },
});
