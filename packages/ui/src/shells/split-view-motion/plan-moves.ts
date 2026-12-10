import type { MotionEngine } from "../../motion/create-motion-engine.ts";
import { captureBoxes, pickBoxes } from "../../motion/pick-boxes.ts";
import {
  intersect,
  movingElements,
  playLayout,
  rectIn,
  type LayoutSnapshot,
  type Rect,
} from "../../motion/play-layout.ts";
import { writeStyles } from "../../motion/px.ts";
import { springOf, springRoles } from "../../motion/spring-roles.ts";
import { SELECTOR } from "./is-view-stacked.ts";
import type { SplitViewMarkElement } from "./types.ts";

const noStart = () => {};

/**
 * Moves each Shared element in `moved` from the box it has there. It also
 * moves each box of the content page that `pickBoxes` picks, from its box in
 * `boxes`. All of it is one `playLayout`, so a box inside another box that
 * moves takes only its own move. When the motion starts, the content column
 * shows `shift` px from its place and springs back on its own, so a box in it
 * moves `shift` px less. What the page shows also sits `lift` px below its
 * place then.
 *
 * @internal
 */
export function planMoves(
  engine: MotionEngine,
  view: HTMLElement,
  content: HTMLElement | null,
  boxes: LayoutSnapshot | null,
  moved: ReadonlyMap<SplitViewMarkElement, Rect>,
  flying: readonly Element[],
  shift: number,
  lift: number,
) {
  const page =
    content?.querySelector<HTMLElement>(SELECTOR.page("current")) ?? null;
  const offset = { dx: shift, dy: lift };
  const from = new Map<HTMLElement | SVGElement, Rect>(
    boxes === null || page === null
      ? []
      : pickBoxes(page, boxes, { avoid: flying, offset }),
  );
  for (const [element, rect] of moved) from.set(element, rect);
  if (from.size === 0) return noStart;
  const fromOf: ReadonlyMap<Element, Rect> = from;
  const moving = new Map<Element, typeof offset>(
    content === null ? [] : [[content, offset]],
  );
  return () => {
    playLayout(
      engine,
      { origin: view, rectOf: (element) => fromOf.get(element) },
      from.keys(),
      { spring: springOf(springRoles.move), moving },
    );
  };
}

/**
 * The boxes of the content page as the screen last showed them. `x` is where
 * the inline-start edge of `content` was, measured from the view's, `width`
 * is the width it had, and `top` is the padding at the block start of what the
 * page showed. The content column takes that width and that padding for the
 * read, and gives them up in the same task. The page shows the current DOM,
 * which can differ from what was shown, for example a row that is now
 * selected.
 *
 * @internal
 */
export function boxesAt(
  engine: MotionEngine,
  view: HTMLElement,
  content: HTMLElement,
  x: number,
  width: number,
  top: string | null,
): LayoutSnapshot | null {
  const page = content.querySelector(SELECTOR.page("current"));
  if (page === null || width <= 0) return null;
  const padded =
    top === null ? null : page.querySelector<HTMLElement>(SELECTOR.padded);
  const paddedStyle = padded?.style.cssText;
  if (padded != null && top !== null) {
    writeStyles(padded, { "padding-block-start": top });
  }
  const style = content.style.cssText;
  const given = `${String(width)}px`;
  writeStyles(content, {
    "box-sizing": "border-box",
    "flex-grow": "0",
    "flex-shrink": "0",
    "flex-basis": "auto",
    width: given,
    "min-width": given,
    "max-width": given,
  });
  // Read with the poses of the motion applied, so that a box that is still
  // moving is measured where it is.
  try {
    const origin = view.getBoundingClientRect();
    const column = rectIn(content, origin);
    const dx = x - column.x;
    const screen = {
      x: -origin.left - dx,
      y: -origin.top,
      width: innerWidth,
      height: innerHeight,
    };
    // The pages clip their content to the column, and the screen clips the
    // column.
    const boxes = captureBoxes(page, view, intersect(column, screen), {
      moving: movingElements(engine),
    });
    return {
      origin: view,
      rectOf: (element) => {
        const rect = boxes.rectOf(element);
        return rect === undefined ? undefined : { ...rect, x: rect.x + dx };
      },
    };
  } finally {
    content.style.cssText = style;
    if (padded != null) padded.style.cssText = paddedStyle ?? "";
  }
}
