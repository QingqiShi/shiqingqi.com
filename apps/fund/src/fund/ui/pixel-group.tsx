import type { PixelRect } from "./pixel-rects.ts";

/** Draws the rectangles of a sprite or a prop. */
export function PixelGroup({ rects }: { rects: readonly PixelRect[] }) {
  return rects.map((rect, index) => (
    <rect
      key={index}
      x={rect.x}
      y={rect.y}
      width={rect.width}
      height={rect.height}
      fill={rect.fill}
    />
  ));
}
