import { bind, type Binding } from "./bind.ts";
import type { MotionEngine } from "./create-motion-engine.ts";
import { createMotionValue, type MotionValue } from "./create-motion-value.ts";
import { mix, unit } from "./mix.ts";
import { MIN_MOVE } from "./play-layout.ts";
import { px } from "./px.ts";
import { springOf, springRoles, type Spring } from "./spring-roles.ts";

/**
 * The media query that matches a pointer that can hover, so that a hover fill can show.
 *
 * @internal
 */
export const CAN_HOVER_QUERY = "(hover: hover) and (pointer: fine)";
/**
 * The spring of a hover fill, both when it glides and when it fades.
 *
 * @internal
 */
export const HOVER_SPRING = springOf(springRoles.surface);
/**
 * A fill at or below this opacity has no position to glide from.
 *
 * @internal
 */
export const FADED = 0.05;
/** The scale a fill grows in from when it has no previous row to move from. */
const GROW_FROM = 0.92;
/** The scale of a fill while a press holds it. */
const PRESSED_SCALE = 0.97;

/** @internal */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The box of `element` in the coordinates of a fill inside `holder`: measured
 * from the padding box of `holder`, in the px of `holder`.
 *
 * @internal
 */
export function boxIn(holder: HTMLElement, element: Element): Box {
  const origin = holder.getBoundingClientRect();
  const { left, top, width, height } = element.getBoundingClientRect();
  // An ancestor can have a scale, such as from a motion or a thumbnail, and the
  // fill is scaled by it too. Divide the scale out of the measurements, or it
  // would apply to the fill twice. `offsetWidth` is rounded and ignores scale,
  // so compare it with the rounded width.
  const scale =
    Math.round(origin.width) === holder.offsetWidth
      ? 1
      : origin.width / holder.offsetWidth;
  return {
    x: (left - origin.left) / scale - holder.clientLeft,
    y: (top - origin.top) / scale - holder.clientTop,
    width: width / scale,
    height: height / scale,
  };
}

/**
 * One element inside a list of rows that springs from row to row, such as the
 * hover fill of a `NavList` or a Segment track.
 *
 * @internal
 */
export interface Fill {
  readonly element: HTMLElement;
  readonly box: readonly [MotionValue, MotionValue, MotionValue, MotionValue];
  readonly shown: MotionValue;
  readonly size: MotionValue;
  readonly pressed: MotionValue;
  readonly binding: Binding;
  readonly spring: Spring;
}

/**
 * The fill fades with a `filter`, not with `opacity`. The style of a Segment
 * track fill sets `opacity` to hide the fill while the effect layer draws the
 * indicator, and an inline `opacity` would override it.
 *
 * @internal
 */
export function createFill(
  engine: MotionEngine,
  element: HTMLElement,
  spring: Spring,
): Fill {
  const length = () =>
    createMotionValue(engine, 0, { spring, precision: MIN_MOVE });
  const box = [length(), length(), length(), length()] as const;
  const shown = createMotionValue(engine, 0, { spring });
  const size = createMotionValue(engine, GROW_FROM, { spring });
  const pressed = createMotionValue(engine, 0, { spring });
  const binding = bind(element, [...box, shown, size, pressed], {
    pose: (x, y, width, height, at, scale, press) => ({
      translate: `${px(x)} ${px(y)}`,
      width: px(Math.max(0, width)),
      height: px(Math.max(0, height)),
      filter: `opacity(${unit(at).toFixed(3)})`,
      scale: (scale * mix(1, PRESSED_SCALE, press)).toFixed(4),
    }),
  });
  return { element, box, shown, size, pressed, binding, spring };
}

/**
 * Sets how visible the fill is, from 0 to 1, with no motion. A fainter fill is
 * also smaller.
 *
 * @internal
 */
export function setShown(fill: Fill, at: number) {
  fill.shown.set(at);
  fill.size.set(mix(GROW_FROM, 1, at));
}

/**
 * Fades a fill in or out, and grows or shrinks it along with the fade.
 *
 * @internal
 */
export function showTo(fill: Fill, isShown: boolean) {
  fill.shown.to(isShown ? 1 : 0);
  fill.size.to(isShown ? 1 : GROW_FROM);
}

/** @internal */
export function placeAt(fill: Fill, box: Box) {
  const [x, y, width, height] = fill.box;
  x.set(box.x);
  y.set(box.y);
  width.set(box.width);
  height.set(box.height);
}

/**
 * How a fill trails a leader, as a row below a panel trails the panel: through
 * the spring `link`, behind a leader that `lead` positions.
 *
 * @internal
 */
export interface FillTrail {
  readonly link: Spring;
  /** The leader's position as a share of the remaining distance to the fill, and how fast it closes that distance, in 1/s. */
  readonly lead: { readonly share: number; readonly rate: number };
}

/** @internal */
export function springTo(
  fill: Fill,
  box: Box,
  spring = fill.spring,
  trail?: FillTrail | null,
) {
  const targets = [box.x, box.y, box.width, box.height];
  fill.box.forEach((value, index) => {
    const target = targets[index];
    const gap = value.get() - target;
    value.to(target, {
      spring,
      trail:
        trail == null || gap === 0
          ? undefined
          : {
              link: trail.link,
              leader: {
                value: target + gap * trail.lead.share,
                velocity: -gap * trail.lead.rate,
              },
            },
    });
  });
}

/**
 * Keeps a fill on its row while the layout moves the row.
 *
 * @internal
 */
export function follow(fill: Fill, box: Box) {
  const values = fill.box;
  const targets = [box.x, box.y, box.width, box.height];
  if (values.some((value) => value.isMoving)) {
    if (
      values.some(
        (value, index) => Math.abs(value.target - targets[index]) >= MIN_MOVE,
      )
    ) {
      springTo(fill, box);
    }
    return;
  }
  placeAt(fill, box);
}

/**
 * Shows a hover fill at `to`. A fill that is already visible glides there.
 * With `growsIn`, or when the fill is faint, it grows in at `to` instead.
 *
 * @internal
 */
export function glideTo(fill: Fill, to: Box, growsIn: boolean) {
  if (growsIn || fill.shown.get() <= FADED) {
    placeAt(fill, to);
    setShown(fill, 0);
  } else {
    springTo(fill, to);
  }
  showTo(fill, true);
}
