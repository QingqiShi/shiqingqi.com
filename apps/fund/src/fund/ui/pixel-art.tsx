import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import { overBox, type Box } from "./over-box.ts";
import { PixelGroup } from "./pixel-group.tsx";
import type { PixelRect } from "./pixel-rects.ts";

const styles = stylex.create({
  art: { display: "block", overflow: "visible" },
  crisp: { shapeRendering: "crispEdges" },
});

/**
 * A sprite's rectangles as an element of its own, placed over `box` in a
 * parent whose rectangle is `of`. Only such an element moves, never a part
 * inside an SVG: when a part inside an SVG moves, Safari repaints the SVG on
 * every frame, but it moves an element without repainting it.
 */
export function PixelArt({
  rects,
  box,
  of = box,
  isCrisp = false,
  css,
}: {
  rects: readonly PixelRect[];
  /** The area, in the rectangles' own coordinates, that the element covers. The rectangles may draw past it. */
  box: Box;
  /** The parent's rectangle in the same coordinates. When omitted, the element fills the parent. */
  of?: Box;
  isCrisp?: boolean;
  css?: StyleProp;
}) {
  return (
    <svg
      aria-hidden
      viewBox={`${String(box.x)} ${String(box.y)} ${String(box.width)} ${String(box.height)}`}
      css={[styles.art, overBox(box, of), isCrisp && styles.crisp, css]}
    >
      <PixelGroup rects={rects} />
    </svg>
  );
}
