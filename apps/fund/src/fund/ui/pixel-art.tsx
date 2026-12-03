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
 * A sprite's rectangles as an element of its own, which lies over `box` of a
 * parent that is `of`. What moves is such an element and never a part inside
 * an SVG: Safari repaints the SVG in every frame for a part that moves, and
 * moves an element without painting it again.
 */
export function PixelArt({
  rects,
  box,
  of = box,
  isCrisp = false,
  css,
}: {
  rects: readonly PixelRect[];
  /** The part of the rectangles' own coordinates that the element covers; they may draw past it. */
  box: Box;
  /** The parent in the same coordinates; the element fills it when left out. */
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
