import * as stylex from "@stylexjs/stylex";
import { color } from "../../color.stylex.ts";
import { tabViewWidth } from "../../primitives/view-width.stylex.ts";
import { scrollMaskTokens } from "../../surfaces/scroll-mask.stylex.ts";
import { layer, space } from "../../tokens.stylex.ts";
import { splitViewQueries } from "../navigation-split-view-layout.stylex.ts";
import { splitViewTokens } from "../navigation-split-view.stylex.ts";

const SIDEBAR_INLINE_SIZE = `calc(${splitViewTokens.sidebarInlineSize} + env(safe-area-inset-left))`;

// A hidden column leaves the flow but keeps its box, its width and its scroll
// position, so that it shows again as it was.
/** @internal */
export const sidebarStyles = stylex.create({
  base: {
    flexShrink: 0,
  },
  full: {
    inlineSize: splitViewTokens.sidebarInlineSize,
  },
  // Beside the content, the list is the sidebar. It lies on the canvas, which
  // has the sidebar fill, and in a `TabView` it sits under the destinations of
  // that view.
  onCanvas: {
    backgroundColor: {
      default: color.background,
      [splitViewQueries.contentBesideSidebar]: "transparent",
    },
  },
  // In a `TabView` narrower than 72rem, the list is hidden when a detail shows
  // beside the content, and the rail of that view holds the destinations.
  awayBesideDetail: {
    display: {
      default: "flex",
      [tabViewWidth.sidebarNarrow]: "none",
    },
  },
  // Outside a `TabView`, the list is always hidden when a detail shows.
  awayBesideDetailAlways: {
    display: "none",
  },
  // The user collapsed the sidebar of a view that has its own button. When
  // the sidebar shows beside the content, it keeps its box, but takes no room
  // and is hidden. The button in it makes itself visible, over the content,
  // at the position it has in the sidebar. When the view is narrower, the
  // list stays the first page. The column applies the styles of its sticky
  // box, from `useEffectSticky`, after these. While the sidebar is not stuck,
  // those styles set a `zIndex` that overrides the one here.
  buttonOnly: {
    zIndex: {
      default: "auto",
      [splitViewQueries.contentBesideSidebar]: layer.raised,
    },
    marginInlineEnd: {
      default: 0,
      [splitViewQueries.contentBesideSidebar]: `calc(-1 * ${SIDEBAR_INLINE_SIZE})`,
    },
  },
  // After the styles that put the sidebar at the root of the stack.
  buttonOnlyAtRoot: {
    visibility: {
      default: "visible",
      [splitViewQueries.contentBesideSidebar]: "hidden",
    },
  },
  // After the styles that put the sidebar under the content.
  buttonOnlyUnder: {
    visibility: "hidden",
  },
  fullContent: {
    paddingInline: space._3,
  },
  hidden: {
    position: "absolute",
    insetBlockStart: 0,
    insetBlockEnd: 0,
    insetInlineStart: 0,
    visibility: "hidden",
  },
  fullBesideContent: {
    position: {
      default: "absolute",
      [splitViewQueries.contentBesideSidebar]: "relative",
    },
    insetBlockStart: {
      default: 0,
      [splitViewQueries.contentBesideSidebar]: "auto",
    },
    insetBlockEnd: {
      default: 0,
      [splitViewQueries.contentBesideSidebar]: "auto",
    },
    insetInlineStart: {
      default: 0,
      [splitViewQueries.contentBesideSidebar]: "auto",
    },
    visibility: {
      default: "hidden",
      [splitViewQueries.contentBesideSidebar]: "visible",
    },
  },
  // When the page scrolls the content, the sidebar beside it stays on the
  // screen, as tall as the screen, and scrolls its own list. These come after
  // the styles that put the sidebar at the root of the stack.
  sticksAtRoot: {
    position: {
      default: "relative",
      [splitViewQueries.contentBesideSidebar]: "sticky",
    },
    insetBlockStart: 0,
    alignSelf: {
      default: "auto",
      [splitViewQueries.contentBesideSidebar]: "flex-start",
    },
    blockSize: {
      default: "auto",
      [splitViewQueries.contentBesideSidebar]: "100dvh",
    },
  },
  // After the styles that put the sidebar under the content.
  sticksUnder: {
    position: {
      default: "absolute",
      [splitViewQueries.contentBesideSidebar]: "sticky",
    },
    insetBlockStart: 0,
    alignSelf: {
      default: "auto",
      [splitViewQueries.contentBesideSidebar]: "flex-start",
    },
    blockSize: {
      default: "auto",
      [splitViewQueries.contentBesideSidebar]: "100dvh",
    },
  },
  // The footer slot of a sidebar that stays on the screen. Beside the content,
  // the slot is fixed to the bottom of the viewport instead of sticking to the
  // bottom of the sidebar. Safari on an iPad collapses its top bar while the
  // page scrolls, and updates `dvh` only when that animation ends, so the
  // bottom of the sidebar would jump then. The bottom of the viewport does not
  // move. The slot has no inline inset, so it stays at the inline start of the
  // sidebar. It is as wide as the list, which is narrower than the sidebar
  // when a scrollbar takes space. A fixed box prints on every page, so in
  // print the slot is sticky.
  footerSlot: {
    position: {
      default: "fixed",
      [splitViewQueries.noSidebarBeside]: "static",
      "@media print": "sticky",
    },
    inlineSize: {
      default: `calc(${SIDEBAR_INLINE_SIZE} - ${scrollMaskTokens.scrollbar})`,
      [splitViewQueries.noSidebarBeside]: "auto",
    },
  },
  // The fixed slot takes no space in the scroller, so the scroller pads its
  // end by the size of the slot, and the last row scrolls clear of the footer.
  scrollerAboveFooter: {
    paddingBlockEnd: {
      default: scrollMaskTokens.endChrome,
      [splitViewQueries.noSidebarBeside]: 0,
      "@media print": 0,
    },
  },
});
