import { createContext } from "react";
import { mix } from "../motion/mix.ts";
import type { Rect } from "../motion/play-layout.ts";
import { px, type Styles } from "../motion/px.ts";
import { border } from "../tokens.stylex.ts";

/**
 * The element that moves back while a `Sheet` slides over it below `md`, such
 * as the screen under a sheet on a phone, or `null`. The sheet's motion moves
 * it, so it moves with the card on the compositor.
 *
 * @internal
 */
export const SheetRecedeContext = createContext<HTMLElement | null>(null);

/** How much smaller the element gets, as a share of its size, and how far, in px, it drops. */
const RECEDE = { scale: 0.065, drop: 10 } as const;

/**
 * The styles that the element keeps while a sheet is over it: it shrinks
 * from the middle of its top edge, and its corners are rounded.
 *
 * @internal
 */
const RECEDE_SHAPE: Styles = {
  "transform-origin": "50% 0",
  "border-radius": border.radius_4,
  "corner-shape": "squircle",
  overflow: "clip",
};

/**
 * `RECEDE_SHAPE` for `element` as it shows now. When the element is taller
 * than the viewport, such as a view that the page scrolls, it shrinks from
 * the middle of the top edge of the viewport and is clipped to the part in
 * the viewport, so it shows as one screen.
 *
 * @internal
 */
export function recedeShapeOf(element: HTMLElement): Styles {
  const { top, bottom } = element.getBoundingClientRect();
  const above = Math.max(0, -top);
  const below = Math.max(0, bottom - window.innerHeight);
  if (above < 0.5 && below < 0.5) return RECEDE_SHAPE;
  return {
    ...RECEDE_SHAPE,
    "transform-origin": `50% ${px(above)}`,
    "clip-path": `inset(${px(above)} 0 ${px(below)} 0 round ${border.radius_4})`,
  };
}

const scaleOf = (page: number) => 1 - RECEDE.scale * page;

/**
 * The transform of the element when the dimmed page is `page` of the way in:
 * 0 when no sheet is over it and 1 when a sheet is at rest over it.
 *
 * @internal
 */
export function recedePose(page: number): Styles {
  return {
    transform: `translateY(${px(RECEDE.drop * page)}) scale(${scaleOf(page).toFixed(4)})`,
  };
}

/**
 * Where `rect` shows when the dimmed page is `page` of the way in. `rect` is
 * a box in `element`, and `element` is the box of the element, both at their
 * places with no transform. Both are in viewport coordinates.
 *
 * @internal
 */
export function recededRect(rect: Rect, element: Rect, page: number): Rect {
  const scale = scaleOf(page);
  const middle = element.x + element.width / 2;
  // As in `recedeShapeOf`, the element shrinks from the top of the viewport
  // when its top is above it.
  const top = Math.max(element.y, 0);
  return {
    x: mix(middle, rect.x, scale),
    y: mix(top, rect.y, scale) + RECEDE.drop * page,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}
