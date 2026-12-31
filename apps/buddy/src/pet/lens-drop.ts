import { mix, unit } from "@tuja/ui/motion/mix";
import { clamp } from "./clamp.ts";
import { svg } from "./svg.ts";
import type { LensCell, Point } from "./types.ts";

/** The size of the drop that carries the number over the finger. */
const DROP_SIZE = 56;
/** How far over the finger the centre of the drop hangs, so that a fingertip does not cover it. */
const DROP_RISE = 62;

function roundedSquare({ x, y, size, corner: share = 0.25 }: LensCell) {
  const half = size / 2;
  const corner = size * share;
  const side = size - 2 * corner;

  return svg`M${x - half + corner},${y - half}h${side}q${corner},0 ${corner},${corner}v${side}q0,${corner} ${-corner},${corner}h${-side}q${-corner},0 ${-corner},${-corner}v${-side}q0,${-corner} ${corner},${-corner}z`;
}

export type LensDrop = LensCell & {
  /** The outline of the drop, down to the mark that it comes from. */
  outline: string;
  /** The outline of that mark. */
  source: string;
};

/**
 * The pressed mark, pulled up over the finger. At a `pull` of 0 it lies on
 * its mark, and at 1 it hangs over the finger, with a neck down to the mark.
 * It stays between the sides of a chart of this width.
 */
export function lensDrop(
  width: number,
  cell: LensCell,
  finger: Point,
  pull: number,
): LensDrop {
  const size = mix(cell.size, DROP_SIZE, pull);
  const half = size / 2;
  const dropX = clamp(finger.x, DROP_SIZE / 2, width - DROP_SIZE / 2);
  const x = mix(cell.x, dropX, pull);
  const y = mix(cell.y, finger.y - DROP_RISE, pull);
  const corner = size * 0.27;
  const foot = cell.size * 0.34;
  const footY = cell.y - cell.size * 0.2;
  const gap = footY - y - half;
  const source = roundedSquare(cell);
  if (gap <= 2)
    return {
      x,
      y,
      size,
      outline: roundedSquare({ x, y, size }),
      source,
    };
  const shoulder = y + half - corner - half * 0.45 * unit(pull);
  const bulge = y + half + gap * 0.35;
  const waist = footY - gap * 0.75;
  const outline =
    svg`M${x - half + corner},${y - half}H${x + half - corner}Q${x + half},${y - half} ${x + half},${y - half + corner}` +
    svg`V${shoulder}C${x + half},${bulge} ${cell.x + foot * 0.55},${waist} ${cell.x + foot},${footY}` +
    svg`H${cell.x - foot}C${cell.x - foot * 0.55},${waist} ${x - half},${bulge} ${x - half},${shoulder}` +
    svg`V${y - half + corner}Q${x - half},${y - half} ${x - half + corner},${y - half}Z`;

  return { x, y, size, outline, source };
}
