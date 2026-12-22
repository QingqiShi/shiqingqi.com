import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { root } from "@tuja/ui/primitives/root.stylex";
import { scheme } from "./inverse-scheme.stylex.ts";

// Every color token is a `light-dark()` pair, so `color-scheme` alone decides
// the theme. By default it follows the OS, and a stored theme overrides that.
export const globalStyles = stylex.create({
  forceLight: {
    colorScheme: "light",
    [scheme.inverse]: "dark",
  },
  forceDark: {
    colorScheme: "dark",
    [scheme.inverse]: "light",
  },
  body: {
    position: "relative",
  },
  html: {
    backgroundColor: color.background,
  },
});

export function getDocumentClassName(theme?: string | null) {
  const forced =
    theme === "dark"
      ? globalStyles.forceDark
      : theme === "light" && globalStyles.forceLight;
  return stylex.props(root.html, forced, globalStyles.html).className ?? "";
}
