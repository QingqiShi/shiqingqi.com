import * as stylex from "@stylexjs/stylex";

export const homeTokens = stylex.defineVars({
  /**
   * The height of a screen with the browser's toolbar in view. In some new tabs
   * Safari on iOS gives the whole display as `svh`, with its toolbar over the
   * end of it. `dvh` is right there, and elsewhere it is never less than `svh`.
   * It grows when the toolbar goes, so `KeepScreen` then holds the first height.
   */
  screen: "min(100svh, 100dvh)",
});

const IOS = "@supports (-webkit-touch-callout: none)";

export const homeLayout = stylex.defineVars({
  /**
   * Safari on iOS paints the page behind its status bar only after the page
   * scrolls. So the page starts with this space, and the snap to the first
   * screen scrolls past it as the page opens. It is at least as tall as the bars
   * at the top of the display, and zero where no toolbar shrinks.
   */
  behindStatusBar: {
    default: "0px",
    [IOS]: `min((100lvh - ${homeTokens.screen}) * 16, max((100lvh - ${homeTokens.screen}) * 1.6, 4.5rem))`,
  },
  /**
   * Safari on iOS also shows the page behind its status bar and around its
   * floating toolbar, outside the viewport. This space keeps the other screens
   * out of sight there, and is zero where the browser has no such toolbar. It is
   * a margin, because a screen taller than the viewport does not snap. The
   * toolbar of a closed iPhone Duo hardly shrinks, so there the least counts.
   */
  behindToolbar: `min((100lvh - ${homeTokens.screen}) * 16, max((100lvh - ${homeTokens.screen}) * 3.5, 7rem))`,
});
