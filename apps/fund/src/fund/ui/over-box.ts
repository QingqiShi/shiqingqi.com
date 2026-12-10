import * as stylex from "@stylexjs/stylex";

/** A rectangle in the coordinates of the room, a sprite or a bubble. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const styles = stylex.create({
  at: (x: string, y: string, width: string, height: string) => ({
    position: "absolute",
    insetInlineStart: x,
    insetBlockStart: y,
    inlineSize: width,
    blockSize: height,
  }),
});

const percent = (part: number, whole: number) =>
  `${String((part / whole) * 100)}%`;

/** Places an element over `box` in a positioned parent whose rectangle is `of`, both in the same coordinates. */
export function overBox(box: Box, of: Box) {
  return styles.at(
    percent(box.x - of.x, of.width),
    percent(box.y - of.y, of.height),
    percent(box.width, of.width),
    percent(box.height, of.height),
  );
}
