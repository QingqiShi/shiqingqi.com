import { clamp } from "../clamp.ts";
import type { LiquidControl, Pill } from "./liquid-reader.ts";

/**
 * The pill at `index`, a stop index that can be fractional: between two
 * stops, the target and the span go from one to the other.
 *
 * @internal
 */
export function pillAt(stops: readonly Pill[], index: number): Pill {
  const i = clamp(Math.floor(index), 0, Math.max(0, stops.length - 2));
  const from = stops[i];
  const to = stops.at(i + 1) ?? from;
  const t = clamp(index - i, 0, 1);
  return {
    target: from.target + (to.target - from.target) * t,
    span: from.span + (to.span - from.span) * t,
  };
}

/**
 * Where the segment of the pill of `target` and `span` starts and ends along
 * the track, in rest radii: one rest radius past the pill on each side.
 *
 * @internal
 */
export function segmentOf({ target, span }: Pill): readonly [number, number] {
  return [target - span - 1, target + span + 1];
}

/**
 * The direction, 1 or -1, in which the liquid moves along the track from stop
 * `from` to stop `position`. Position 0 always gives -1, and the last stop
 * always gives 1.
 *
 * @internal
 */
export function headingTo(position: number, from: number, last: number) {
  if (position <= 0) {
    return -1;
  }
  return position >= last || position >= from ? 1 : -1;
}

/**
 * How far `pointerAt` is across the page from the centre of the rest shape
 * of the pill of `target` and `span`, as a share of the shape's half width,
 * clamped to -1 to 1: this is `EdgeLight.lean`. A vertical track has its
 * pill down the page, so across the page the shape is only as wide as a thumb.
 *
 * @internal
 */
export function leanTowards(
  pointerAt: number,
  { originX, radius, vertical }: LiquidControl,
  target: number,
  span: number,
) {
  const [centre, half] =
    vertical === true
      ? [originX, radius]
      : [originX + target * radius, (span + 1) * radius];
  return clamp((pointerAt - centre) / half, -1, 1);
}
