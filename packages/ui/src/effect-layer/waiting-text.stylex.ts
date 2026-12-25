import * as stylex from "@stylexjs/stylex";

/**
 * How a text looks while it waits for its next words, on the page and in the
 * Spectrum effect, so that the effect takes over with no change: the share of
 * its ink that it shows, and how long that look takes to come and to go.
 *
 * @internal
 */
export const waitingText = stylex.defineConsts({
  ink: 0.55,
  fade: "450ms",
});
