import * as stylex from "@stylexjs/stylex";
import { layout, space } from "../tokens.stylex.ts";

const GUTTER_START = `calc(${space._3} + env(safe-area-inset-left))`;
const GUTTER_END = `calc(${space._3} + env(safe-area-inset-right))`;

/**
 * The page gutter: the least space between the edge of the screen and the
 * content, `space._3` past the safe area. The page column never comes closer
 * to the edge than this. Each shell starts from this value, and each column of
 * a `NavigationSplitView` or a `NavigationStack` sets it to the gutter that the
 * column has at its width. Use it for a box that steps out of the page column by
 * one gutter, or for a control fixed at the edge of the screen.
 */
export const pageGutter = stylex.defineVars({
  inlineStart: GUTTER_START,
  inlineEnd: GUTTER_END,
});

/**
 * The page gutter where a shell starts, so that a shell shown inside a column
 * of another, as in the docs, does not take the gutter of that column.
 *
 * @internal
 */
export const shellGutter = stylex.create({
  start: {
    [pageGutter.inlineStart]: GUTTER_START,
    [pageGutter.inlineEnd]: GUTTER_END,
  },
});

/** The page column's width. A surface sets it for itself, as it does `cornerTokens.height`. */
export const pageColumnTokens = stylex.defineVars({
  /** The width of the page column, its gutters included. */
  inlineSize: layout.maxInlineSize,
});

const INSET_START = `max(${GUTTER_START}, calc((100% - ${pageColumnTokens.inlineSize}) / 2 + ${space._3}))`;
const INSET_END = `max(${GUTTER_END}, calc((100% - ${pageColumnTokens.inlineSize}) / 2 + ${space._3}))`;

// The page column is padding, not a capped box: the box spans its parent, so
// its background bleeds to the edges while its content sits in the column.
// `100%` in a padding is the inline size of the parent, so the parent must be
// as wide as the box.
export const pageColumn = stylex.create({
  /** A box that spans its parent and sets its content in the page column. */
  base: {
    paddingInlineStart: INSET_START,
    paddingInlineEnd: INSET_END,
  },
  /**
   * A horizontal scroller that spans its parent. Its first and last items
   * rest on the page column, and the items between scroll out to the edges.
   */
  scroller: {
    paddingInlineStart: INSET_START,
    paddingInlineEnd: INSET_END,
    scrollPaddingInlineStart: INSET_START,
    scrollPaddingInlineEnd: INSET_END,
  },
  /**
   * The wide page column: it spans the screen, so the content keeps only the
   * page gutter. Compose it with `base` or `scroller`, for a gallery of cards
   * that takes every column a wide screen has room for. A `NavigationSplitView`
   * with a sidebar starts from this width.
   */
  wide: {
    [pageColumnTokens.inlineSize]: "100%",
  },
  /**
   * The width a page column has by default. A screen takes it by name where it
   * sits in a view that starts from another width, such as a page beside a
   * sidebar. Give it to the `css` of a `NavigationSplitView`, or compose it with
   * `base` or `scroller`, as with the widths below.
   */
  regular: {
    [pageColumnTokens.inlineSize]: layout.maxInlineSize,
  },
  /**
   * The page column of a screen of rows, such as a list of transactions: a row
   * wider than 52rem is hard to read across, from what it starts with to what
   * sits at its end. The width holds the gutters too. Give it to a `TabView`,
   * and each screen of one pane in it takes the width.
   */
  list: {
    [pageColumnTokens.inlineSize]: "54.5rem",
  },
  /** The page column of a settings section, 48rem of fields and short lists. */
  settings: {
    [pageColumnTokens.inlineSize]: "50.5rem",
  },
  /** The page column of a report, 84rem of figures and charts side by side. */
  report: {
    [pageColumnTokens.inlineSize]: "86.5rem",
  },
  /**
   * The regular width for a screen of very large words, such as a home page.
   * On an upright tablet such words look crowded with one gutter beside them,
   * so the column stays further from the edge there.
   */
  poster: {
    [pageColumnTokens.inlineSize]: {
      default: layout.maxInlineSize,
      "@media (min-width: 600px) and (orientation: portrait)": `min(100% - 4rem, ${layout.maxInlineSize})`,
    },
  },
});
