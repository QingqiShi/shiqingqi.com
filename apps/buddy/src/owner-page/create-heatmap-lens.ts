import { createMotionEngine } from "@tuja/ui/motion/create-motion-engine";
import { createMotionValue } from "@tuja/ui/motion/create-motion-value";
import { unit } from "@tuja/ui/motion/mix";
import { px } from "@tuja/ui/motion/px";
import { springOf, springRoles } from "@tuja/ui/motion/spring-roles";
import { clamp } from "#src/pet/clamp.ts";
import {
  centerOf,
  type HeatmapGrid,
  indexOfPlace,
  type Place,
  placeAt,
  placeInGrid,
  placeOfIndex,
  type Point,
} from "#src/pet/heatmap-grid.ts";
import { type LensCell, lensCells } from "#src/pet/lens-cells.ts";
import { type LensDrop, lensDrop } from "#src/pet/lens-drop.ts";

/** A finger that rests this long on the grid picks a day. Before that, a vertical swipe scrolls the page. */
const HOLD_MS = 120;
/** A finger that moves this far sideways picks a day at once. */
const SIDEWAYS_PX = 5;
/** A cell at least this large is a target of its own while the lens is open. */
const TARGET_SIZE = 14;
/** The drag over which a finger that pressed a grown cell gets back over the day under it. */
const CATCH_UP_PX = 70;
/** The cell sizes between which its number fades in. */
const FIGURE_FROM = 17;
const FIGURE_TO = 19;
/** The font size of the numbers in the markup, which the lens scales. */
export const FIGURE_FONT = 12;

/** The elements that the lens moves. React draws them, and leaves these styles to the lens. */
export type HeatmapLensParts = {
  root: HTMLElement;
  svg: SVGSVGElement;
  cells: SVGGElement;
  today: SVGRectElement;
  /** The months and the key, which step back while the lens is open. */
  labels: SVGGElement;
  halo: SVGEllipseElement;
  ring: SVGRectElement;
  figures: SVGGElement;
  drop: SVGGElement;
  dropRim: SVGPathElement;
  dropBody: SVGPathElement;
  dropFigure: SVGTextElement;
  label: HTMLElement;
};

type Shown = {
  grid: HeatmapGrid;
  /** The picked cell, or null before the first pick. */
  picked: number | null;
  /** The width of each number at a font size of 1, and its cell, in the order of the drawn numbers. */
  figures: ReadonlyArray<{ index: number; em: number }>;
  dropEm: number;
};

type LensEvents = {
  /** Gets the number of the picked day. */
  onPick: (day: number) => void;
  onOpenChange: (isOpen: boolean) => void;
};

type Press = {
  id: number;
  from: Point;
  at: Point;
  start: Place;
  isPicking: boolean;
};

const transformOf = (
  { x, y }: Point,
  scaleX: number,
  scaleY: number = scaleX,
) =>
  `translate(${px(x)}, ${px(y)}) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;

/** The scale at which a number fits a cell of this size, up to the font size `most`. */
const figureScale = (size: number, em: number, most: number) =>
  Math.min(most, size * 0.4, (size * 0.8) / em) / FIGURE_FONT;

/**
 * Lets a visitor read any day of a heatmap whose cells are far smaller than
 * a fingertip. The cells near the finger grow in place, and the pressed one
 * comes up over the finger like a drop, so that the finger does not cover its
 * number. When the finger lifts, the drop falls back into its cell and the
 * lens stays open, so that the visitor can tap a grown cell next to it. A
 * mouse covers nothing, so it gets no drop, and the lens closes behind it.
 */
export function createHeatmapLens(
  parts: HeatmapLensParts,
  { onPick, onOpenChange }: LensEvents,
) {
  const { root, svg } = parts;
  const engine = createMotionEngine();
  const light = { spring: springOf(springRoles.trail) };
  const column = createMotionValue(engine, 0);
  const row = createMotionValue(engine, 0);
  const swell = createMotionValue(engine, 0);
  const pull = createMotionValue(engine, 0);
  // The drop follows the finger on a lighter spring than the cells, so it stays over the finger.
  const fingerColumn = createMotionValue(engine, 0, light);
  const fingerRow = createMotionValue(engine, 0, light);

  let shown: Shown | null = null;
  let drawn: LensCell[] = [];
  let labelSize = { width: 0, height: 0 };
  /** The CSS pixels in one unit of the drawing. */
  let scale = 1;
  let isOpen = false;
  let isPainted = false;
  let press: Press | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let stopTicking: (() => void) | null = null;

  const cellRects = () => parts.cells.querySelectorAll("rect");

  function clear() {
    for (const cell of [...cellRects(), parts.today]) {
      cell.style.removeProperty("transform");
    }
    for (const part of [parts.halo, parts.ring, parts.figures, parts.drop]) {
      part.style.opacity = "0";
    }
    parts.labels.style.removeProperty("opacity");
    parts.label.style.opacity = "0";
    isPainted = false;
  }

  function paintCells({ grid }: Shown) {
    const move = (element: SVGElement, index: number) => {
      const { x, y, size } = drawn[index];
      const rest = centerOf(grid, placeOfIndex(index));
      element.style.transform = transformOf(
        { x: x - rest.x, y: y - rest.y },
        size / grid.cell,
      );
    };
    for (const [i, element] of cellRects().entries()) move(element, i);
    move(parts.today, grid.count - 1);
  }

  function paintDrop(
    { grid, dropEm }: Shown,
    cell: LensCell,
    open: number,
  ): LensDrop | null {
    const up = pull.get();
    const isUp = up > 0.01;
    parts.drop.style.opacity = isUp ? "1" : "0";
    if (!isUp) return null;
    const drop = lensDrop(
      grid,
      cell,
      { column: fingerColumn.get(), row: fingerRow.get() },
      up,
    );
    parts.dropRim.setAttribute("d", drop.outline);
    parts.dropRim.style.opacity = String(Math.min(up * 3, open));
    parts.dropBody.setAttribute("d", drop.outline + drop.source);
    parts.dropFigure.style.transform = transformOf(
      drop,
      figureScale(drop.size, dropEm, 19),
    );

    return drop;
  }

  function paintFigures(
    { figures }: Shown,
    picked: number,
    drop: LensDrop | null,
  ) {
    const source = drawn[picked];
    const isCovered = (index: number) => {
      if (drop === null) return false;
      if (index === picked) return true;
      const { x, y } = drawn[index];

      return (
        Math.abs(x - drop.x) < drop.size / 2 + 14 &&
        y > drop.y - drop.size / 2 - 8 &&
        y < source.y - source.size / 4
      );
    };
    parts.figures.style.opacity = "1";
    const texts = parts.figures.querySelectorAll("text");
    for (const [i, element] of texts.entries()) {
      const { index, em } = figures[i];
      const { size } = drawn[index];
      const fade = unit((size - FIGURE_FROM) / (FIGURE_TO - FIGURE_FROM));
      element.style.opacity = isCovered(index) ? "0" : String(fade);
      element.style.transform = transformOf(
        drawn[index],
        figureScale(size, em, 15),
      );
    }
  }

  function paint() {
    if (shown === null || shown.picked === null) return;
    const amount = swell.get();
    if (!isOpen && !engine.isMoving) {
      if (isPainted) clear();
      return;
    }
    isPainted = true;
    const { grid, picked } = shown;
    const open = unit(amount);
    drawn = lensCells(grid, {
      column: column.get(),
      row: row.get(),
      swell: amount,
    });
    paintCells(shown);
    const cell = drawn[picked];
    const drop = paintDrop(shown, cell, open);
    paintFigures(shown, picked, drop);

    parts.ring.style.opacity = String(
      drop === null ? open : open * unit(1 - pull.get() * 2),
    );
    parts.ring.style.transform = transformOf(cell, cell.size + 4);
    parts.labels.style.opacity = String(1 - open * 0.75);

    // The column of the picked day reaches highest, so the label hangs over it or over the drop.
    const highest = drawn[picked - placeOfIndex(picked).row];
    const top = Math.min(
      highest.y - highest.size / 2,
      drop === null ? Infinity : drop.y - drop.size / 2,
    );
    const labelX = clamp(
      (drop?.x ?? cell.x) * scale - labelSize.width / 2,
      0,
      grid.width * scale - labelSize.width,
    );
    const labelY = top * scale - labelSize.height - 8 + (1 - open) * 10;
    parts.label.style.transform = transformOf({ x: labelX, y: labelY }, 1);
    parts.label.style.opacity = String(open);

    const bottom = grid.top + 7 * grid.pitch;
    const haloTop = top - labelSize.height;
    parts.halo.style.transform = transformOf(
      { x: cell.x, y: (haloTop + bottom) / 2 },
      120,
      (bottom - haloTop) * 0.72,
    );
    parts.halo.style.opacity = String(open);
  }

  function tick() {
    paint();
    if (engine.isMoving) return;
    stopTicking?.();
    stopTicking = null;
  }

  /** While the loop runs, its next tick paints, so a frame paints only once. */
  function play() {
    if (stopTicking !== null) return;
    paint();
    if (engine.isMoving) stopTicking = engine.loop.every(tick);
  }

  function setOpen(next: boolean) {
    if (next === isOpen) return;
    isOpen = next;
    onOpenChange(next);
  }

  /** Picks the day at a place between the cells. `isHeld` says that a finger covers it. */
  function aim(place: Place, isHeld: boolean) {
    if (shown === null) return;
    const { grid, picked } = shown;
    const at = placeInGrid(grid, place);
    if (!isOpen && swell.get() < 0.05) {
      column.set(at.column);
      row.set(at.row);
      fingerColumn.set(at.column);
      fingerRow.set(at.row);
    }
    setOpen(true);
    const index = indexOfPlace(at);
    if (index !== picked) onPick(grid.start + index);
    column.to(at.column);
    row.to(at.row);
    fingerColumn.to(at.column);
    fingerRow.to(at.row);
    swell.to(1);
    pull.to(isHeld ? 1 : 0);
    play();
  }

  function close() {
    clearTimeout(holdTimer);
    press = null;
    if (!isOpen) return;
    setOpen(false);
    swell.to(0);
    pull.to(0);
    play();
  }

  function pointOf(event: PointerEvent, grid: HeatmapGrid): Point {
    const box = svg.getBoundingClientRect();
    const units = grid.width / box.width;

    return {
      x: (event.clientX - box.left) * units,
      y: (event.clientY - box.top) * units,
    };
  }

  /** The grown cell under a tap, which the lens has moved away from its place. */
  function grownCellAt({ x, y }: Point): Place | null {
    if (!isOpen) return null;
    const index = drawn.findIndex(
      (cell) =>
        cell.size > TARGET_SIZE &&
        Math.max(Math.abs(cell.x - x), Math.abs(cell.y - y)) <
          cell.size / 2 + 3,
    );

    return index < 0 ? null : placeOfIndex(index);
  }

  /**
   * Picks the day under the finger in the resting grid. The lens grows around
   * the finger, so this is also the day that the visitor sees there.
   */
  function follow({ from, at, start }: Press, grid: HeatmapGrid) {
    const origin = placeAt(grid, from);
    const place = placeAt(grid, at);
    const moved = Math.hypot(at.x - from.x, at.y - from.y);
    const kept = unit(1 - moved / CATCH_UP_PX);
    aim(
      {
        column: place.column + (start.column - origin.column) * kept,
        row: place.row + (start.row - origin.row) * kept,
      },
      true,
    );
  }

  function pick() {
    if (press === null || shown === null) return;
    clearTimeout(holdTimer);
    press.isPicking = true;
    follow(press, shown.grid);
  }

  function hover(event: PointerEvent, grid: HeatmapGrid) {
    const point = pointOf(event, grid);
    const margin = 2 * grid.pitch;
    const isNear =
      point.y > grid.top - margin &&
      point.y < grid.top + 7 * grid.pitch + margin;
    if (isNear) aim(placeAt(grid, point), false);
    else close();
  }

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse" || shown === null || press !== null)
      return;
    const from = pointOf(event, shown.grid);
    press = {
      id: event.pointerId,
      from,
      at: from,
      start: grownCellAt(from) ?? placeAt(shown.grid, from),
      isPicking: false,
    };
    holdTimer = setTimeout(pick, HOLD_MS);
  }

  function onPointerMove(event: PointerEvent) {
    if (shown === null) return;
    if (event.pointerType === "mouse") {
      hover(event, shown.grid);
      return;
    }
    if (press?.id !== event.pointerId) return;
    press.at = pointOf(event, shown.grid);
    const across = Math.abs(press.at.x - press.from.x);
    const along = Math.abs(press.at.y - press.from.y);
    if (press.isPicking || (across > SIDEWAYS_PX && across > along)) pick();
  }

  function onPointerUp(event: PointerEvent) {
    if (press?.id !== event.pointerId) return;
    pick();
    press = null;
    if (shown === null) return;
    aim(
      {
        column: Math.round(column.target),
        row: Math.round(row.target),
      },
      false,
    );
  }

  function onPointerCancel(event: PointerEvent) {
    if (press?.id !== event.pointerId) return;
    const { isPicking } = press;
    clearTimeout(holdTimer);
    press = null;
    if (isPicking) close();
  }

  function onPointerLeave(event: PointerEvent) {
    if (event.pointerType === "mouse") close();
  }

  // The page must not scroll under a finger that picks a day. `touch-action` cannot say this,
  // because it applies before the finger has shown what it does.
  function onTouchMove(event: TouchEvent) {
    if (press?.isPicking === true && event.cancelable) event.preventDefault();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (shown === null) return;
    const last = shown.grid.count - 1;
    const from = isOpen && shown.picked !== null ? shown.picked : last;
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: from - 7,
      ArrowRight: from + 7,
      ArrowUp: from - 1,
      ArrowDown: from + 1,
      Home: 0,
      End: last,
    };
    if (event.key === "Escape") close();
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    aim(placeOfIndex(clamp(target, 0, last)), false);
  }

  function onPressOutside(event: PointerEvent) {
    if (event.target instanceof Node && root.contains(event.target)) return;
    close();
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  root.addEventListener("pointerdown", onPointerDown, { signal });
  root.addEventListener("pointermove", onPointerMove, { signal });
  root.addEventListener("pointerup", onPointerUp, { signal });
  root.addEventListener("pointercancel", onPointerCancel, { signal });
  root.addEventListener("pointerleave", onPointerLeave, { signal });
  root.addEventListener("touchmove", onTouchMove, { signal, passive: false });
  root.addEventListener("keydown", onKeyDown, { signal });
  root.addEventListener("blur", close, { signal });
  document.addEventListener("pointerdown", onPressOutside, {
    signal,
    capture: true,
  });

  return {
    /** Takes what React has just drawn. */
    show(next: Shown) {
      shown = next;
      scale = svg.getBoundingClientRect().width / next.grid.width;
      labelSize = {
        width: parts.label.offsetWidth,
        height: parts.label.offsetHeight,
      };
      if (stopTicking === null) paint();
    },
    destroy() {
      clearTimeout(holdTimer);
      listeners.abort();
      engine.destroy();
      clear();
    },
  };
}
