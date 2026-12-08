import * as stylex from "@stylexjs/stylex";
import { color } from "../color.stylex.ts";
import { font, latinType } from "../tokens.stylex.ts";

/**
 * Document defaults: `root.html` goes on `<html>` and `root.body` on `<body>`.
 *
 * `root.html` turns on both colour schemes, which every `light-dark()` colour
 * token follows, paints the canvas, and stops mobile browsers from inflating
 * text. It sets no font size, so the visitor's browser font size reaches every
 * `rem` token. On a Chinese page it sets the `latinType` tokens back to plain
 * values. `root.body` sets the text that everything inherits: colour,
 * typeface, a reading leading and tracking, and `overflow-wrap: break-word`,
 * which breaks a word too long for its line, such as a URL, instead of letting
 * it overflow. `break-word` does not change the min-content size, so a flex or
 * grid item still keeps its longest word as its minimum; that item needs
 * `overflow-wrap: anywhere` or a zero minimum size.
 *
 * Text keeps the browser's `text-wrap: wrap`, which fills each line. Safari's
 * `pretty` balances a whole paragraph and gives up line length for it: in a
 * narrow column it adds lines, and in Chinese every line falls well short of
 * the column at any width.
 */
export const root = stylex.create({
  html: {
    colorScheme: "light dark",
    backgroundColor: color.background,
    textSizeAdjust: "100%",
    [latinType.trackingBody]: { default: null, ":lang(zh)": "0" },
    [latinType.trackingHeading]: { default: null, ":lang(zh)": "0" },
    [latinType.trackingDisplay]: { default: null, ":lang(zh)": "0" },
    [latinType.lineHeightHeading]: { default: null, ":lang(zh)": 1.2 },
    [latinType.lineHeightDisplay]: { default: null, ":lang(zh)": 1.1 },
  },
  body: {
    color: color.foreground,
    fontFamily: font.family,
    lineHeight: font.lineHeightBody,
    letterSpacing: latinType.trackingBody,
    overflowWrap: "break-word",
  },
});
