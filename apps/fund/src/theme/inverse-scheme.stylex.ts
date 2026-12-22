import * as stylex from "@stylexjs/stylex";

/**
 * The colour scheme that the page does not have. A box that takes it as its
 * `color-scheme` shows the design system's colours of the other theme, also
 * those of the components in it. `globalStyles` sets it with a stored theme.
 */
export const scheme = stylex.defineVars({
  inverse: {
    default: "dark",
    "@media (prefers-color-scheme: dark)": "light",
  },
});
