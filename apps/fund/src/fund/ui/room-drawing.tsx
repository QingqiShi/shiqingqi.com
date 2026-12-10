import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import type { Box } from "./over-box.ts";

const styles = stylex.create({
  drawing: {
    position: "absolute",
    inset: 0,
    inlineSize: "100%",
    blockSize: "100%",
  },
});

/** The still parts of the room, drawn as one SVG over the whole room. Nothing in it moves: see `PixelArt`. */
export function RoomDrawing({
  room,
  children,
}: {
  room: Box;
  children: ReactNode;
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${String(room.width)} ${String(room.height)}`}
      css={styles.drawing}
    >
      {children}
    </svg>
  );
}
