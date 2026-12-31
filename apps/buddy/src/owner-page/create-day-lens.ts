import { createMotionEngine } from "@tuja/ui/motion/create-motion-engine";
import { createMotionValue } from "@tuja/ui/motion/create-motion-value";
import { mix, unit } from "@tuja/ui/motion/mix";
import { springOf, springRoles } from "@tuja/ui/motion/spring-roles";
import { clamp } from "#src/pet/clamp.ts";
import { type LensDrop, lensDrop } from "#src/pet/lens-drop.ts";
import type {
  LensCell,
  LensFocus,
  LensPlot,
  Place,
  Point,
} from "#src/pet/types.ts";
import { transformOf } from "./transform-of.ts";

/** A finger that rests this long on a chart picks a day. Before that, a vertical swipe scrolls the page. */
const HOLD_MS = 120;
/** A finger that moves this far sideways picks a day at once. */
const SIDEWAYS_PX = 5;
/** The drag over which a finger gets back over the picked day when that day is not under it at first. */
const CATCH_UP_PX = 70;
/** A finger that has rested rolls a little as it lifts. A move this short and this late picks no other day. */
const LIFT_MS = 80;
const LIFT_PX = 6;
/** How far over and under the marks a mouse still picks a day. */
const HOVER_REACH = 14;
/** The room between the label and the marks. Over marks at rest it is small, so that the label covers the words behind it and does not cut through them. */
const LABEL_GAP = { grown: 8, resting: 4 };
/** The mark sizes between which its number fades in. */
const FIGURE_FROM = 17;
const FIGURE_TO = 19;
/** The font size of the numbers in the markup, which the lens scales. */
export const FIGURE_FONT = 12;

/** The elements that every day lens moves. React draws them, and leaves these styles to the lens. */
export type DayLensParts = {
  root: HTMLElement;
  svg: SVGSVGElement;
  /** The words of the chart, which step back while the lens is open. */
  labels: SVGGElement;
  halo: SVGEllipseElement;
  figures: SVGGElement;
  drop: SVGGElement;
  dropRim: SVGPathElement;
  dropBody: SVGPathElement;
  dropFigure: SVGTextElement;
  label: HTMLElement;
};

/** What the marks of a chart look like in one frame. */
export type PaintedMarks = {
  /** The mark of the picked day, which the drop comes from. */
  source: LensCell;
  /** The highest point that the label has to clear. */
  top: number;
  /** Where the number of a day goes, and the room that it has there. */
  figureAt: (index: number) => LensCell;
};

/** What the lens does in one frame. */
export type LensFrame = {
  focus: LensFocus;
  picked: number;
  /** 0 while no day is picked and 1 while the picked mark is lit. */
  open: number;
  /** 1 while the drop hangs over the finger. */
  pull: number;
};

/** Moves the marks of one chart. The rest of the lens is the same for each chart. */
export type LensPainter<Plot extends LensPlot> = {
  paint: (plot: Plot, frame: LensFrame) => PaintedMarks;
  /** The day of the grown mark under a tap, which the lens has moved away from its place. */
  grownAt: (plot: Plot, point: Point) => Place | null;
  /** Puts every mark back to where React drew it. */
  clear: (plot: Plot | null) => void;
};

type Shown<Plot extends LensPlot> = {
  plot: Plot;
  /** The picked day, counted from the first, or null before the first pick. */
  picked: number | null;
  /** The width of each number at a font size of 1, and its day, in the order of the drawn numbers. */
  figures: ReadonlyArray<{ index: number; em: number }>;
  dropEm: number;
};

/**
 * How a day is picked: `held` under a finger, `grown` after that finger has
 * lifted, or `pointed` at by a mouse or the arrow keys.
 */
export type LensPose = "held" | "grown" | "pointed";

const poses = {
  held: { swell: 1, pull: 1 },
  grown: { swell: 1, pull: 0 },
  pointed: { swell: 0, pull: 0 },
} as const satisfies Record<LensPose, { swell: number; pull: number }>;

type LensEvents = {
  /** Gets the number of the picked day. */
  onPick: (day: number) => void;
  /** Gets null when the lens closes. */
  onPose: (pose: LensPose | null) => void;
};

type Press = {
  id: number;
  from: Point;
  at: Point;
  movedAt: number;
  /** Where the finger last rested, and when it left. */
  rest: { at: Point; until: number } | null;
  start: Place;
  isPicking: boolean;
};

/** The scale at which a number fits a mark of this size, up to the font size `most`. */
const figureScale = (size: number, em: number, most: number) =>
  Math.min(most, size * 0.4, (size * 0.8) / em) / FIGURE_FONT;

/**
 * Lets a visitor read any day of a chart whose marks are far smaller than a
 * fingertip. The marks near the finger grow in place, and the pressed one
 * comes up over the finger like a drop, so that the finger does not cover its
 * number. When the finger lifts, the drop falls back into its mark and the
 * lens stays open, so that the visitor can tap a grown mark next to it. A
 * mouse and the arrow keys cover nothing, so for them the marks stay where
 * they are: the picked one lights up, and the label says its number.
 */
export function createDayLens<Plot extends LensPlot>(
  parts: DayLensParts,
  painter: LensPainter<Plot>,
  { onPick, onPose }: LensEvents,
) {
  const { root, svg } = parts;
  const engine = createMotionEngine();
  const light = { spring: springOf(springRoles.trail) };
  const column = createMotionValue(engine, 0);
  const row = createMotionValue(engine, 0);
  const open = createMotionValue(engine, 0);
  const swell = createMotionValue(engine, 0);
  const pull = createMotionValue(engine, 0);
  // The drop follows the finger on a lighter spring than the marks, so it stays over the finger.
  const fingerColumn = createMotionValue(engine, 0, light);
  const fingerRow = createMotionValue(engine, 0, light);

  let shown: Shown<Plot> | null = null;
  let labelSize = { width: 0, height: 0 };
  /** The CSS pixels in one unit of the drawing. */
  let scale = 1;
  let pose: LensPose | null = null;
  let isPainted = false;
  let press: Press | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let stopTicking: (() => void) | null = null;

  function clear() {
    painter.clear(shown?.plot ?? null);
    for (const part of [parts.halo, parts.figures, parts.drop, parts.label]) {
      part.style.opacity = "0";
    }
    parts.labels.style.removeProperty("opacity");
    isPainted = false;
  }

  function paintDrop(
    { plot, dropEm }: Shown<Plot>,
    source: LensCell,
    grown: number,
  ): LensDrop | null {
    const up = pull.get();
    const isUp = up > 0.01;
    parts.drop.style.opacity = isUp ? "1" : "0";
    if (!isUp) return null;
    const drop = lensDrop(
      plot.width,
      source,
      plot.pointOf({ column: fingerColumn.get(), row: fingerRow.get() }),
      up,
    );
    parts.dropRim.setAttribute("d", drop.outline);
    parts.dropRim.style.opacity = String(Math.min(up * 3, grown));
    parts.dropBody.setAttribute("d", drop.outline + drop.source);
    parts.dropFigure.style.transform = transformOf(
      drop,
      figureScale(drop.size, dropEm, 19),
    );

    return drop;
  }

  function paintFigures(
    { figures }: Shown<Plot>,
    picked: number,
    { source, figureAt }: PaintedMarks,
    drop: LensDrop | null,
    grown: number,
  ) {
    const isCovered = (index: number, { x, y }: Point) => {
      if (drop === null) return false;
      if (index === picked) return true;

      return (
        Math.abs(x - drop.x) < drop.size / 2 + 14 &&
        y > drop.y - drop.size / 2 - 8 &&
        y < source.y - source.size / 4
      );
    };
    parts.figures.style.opacity = String(grown);
    const texts = parts.figures.querySelectorAll("text");
    for (const [i, element] of texts.entries()) {
      const { index, em } = figures[i];
      const at = figureAt(index);
      const fade = unit((at.size - FIGURE_FROM) / (FIGURE_TO - FIGURE_FROM));
      element.style.opacity = isCovered(index, at) ? "0" : String(fade);
      element.style.transform = transformOf(at, figureScale(at.size, em, 15));
    }
  }

  function paint() {
    if (shown === null || shown.picked === null) return;
    if (pose === null && !engine.isMoving) {
      if (isPainted) clear();
      return;
    }
    isPainted = true;
    const { plot, picked } = shown;
    const lit = unit(open.get());
    const grown = unit(swell.get());
    const marks = painter.paint(plot, {
      focus: { column: column.get(), row: row.get(), swell: swell.get() },
      picked,
      open: lit,
      pull: pull.get(),
    });
    const drop = paintDrop(shown, marks.source, grown);
    paintFigures(shown, picked, marks, drop, grown);
    parts.labels.style.opacity = String(1 - grown * 0.75);

    const top = Math.min(
      marks.top,
      drop === null ? Infinity : drop.y - drop.size / 2,
    );
    const labelX = clamp(
      (drop ?? marks.source).x * scale - labelSize.width / 2,
      0,
      plot.width * scale - labelSize.width,
    );
    const gap = mix(LABEL_GAP.resting, LABEL_GAP.grown, grown);
    const labelY = top * scale - labelSize.height - gap + (1 - lit) * 10;
    parts.label.style.transform = transformOf({ x: labelX, y: labelY }, 1);
    parts.label.style.opacity = String(lit);

    const haloTop = top - labelSize.height;
    parts.halo.style.transform = transformOf(
      { x: marks.source.x, y: (haloTop + plot.bottom) / 2 },
      120,
      (plot.bottom - haloTop) * 0.72,
    );
    parts.halo.style.opacity = String(grown);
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

  function setPose(next: LensPose | null) {
    if (next === pose) return;
    pose = next;
    onPose(next);
  }

  /** Picks the day at a place between the marks. */
  function aim(place: Place, next: LensPose) {
    if (shown === null) return;
    const { plot, picked } = shown;
    const at = plot.placeInPlot(place);
    if (pose === null && open.get() < 0.05) {
      column.set(at.column);
      row.set(at.row);
      fingerColumn.set(at.column);
      fingerRow.set(at.row);
    }
    setPose(next);
    const index = plot.indexOf(at);
    if (index !== picked) onPick(plot.start + index);
    column.to(at.column, next === "held" && plot.isTight ? light : undefined);
    row.to(at.row);
    fingerColumn.to(at.column);
    fingerRow.to(at.row);
    open.to(1);
    swell.to(poses[next].swell);
    pull.to(poses[next].pull);
    play();
  }

  function close() {
    clearTimeout(holdTimer);
    press = null;
    if (pose === null) return;
    setPose(null);
    open.to(0);
    swell.to(0);
    pull.to(0);
    play();
  }

  function pointOf(event: PointerEvent, plot: Plot): Point {
    const box = svg.getBoundingClientRect();
    const units = plot.width / box.width;

    return {
      x: (event.clientX - box.left) * units,
      y: (event.clientY - box.top) * units,
    };
  }

  /**
   * Picks the day under the finger. The press starts on the day that the
   * finger touched, which the growing marks can move away from under it, and
   * the drag brings the two together again.
   */
  function follow({ from, at, start }: Press, plot: Plot) {
    const origin = plot.placeAt(from);
    const place = plot.placeAt(at);
    const moved = Math.hypot(at.x - from.x, at.y - from.y);
    const kept = unit(1 - moved / CATCH_UP_PX);
    aim(
      {
        column: place.column + (start.column - origin.column) * kept,
        row: place.row + (start.row - origin.row) * kept,
      },
      "held",
    );
  }

  function pick() {
    if (press === null || shown === null) return;
    clearTimeout(holdTimer);
    press.isPicking = true;
    follow(press, shown.plot);
  }

  function hover(event: PointerEvent, plot: Plot) {
    const point = pointOf(event, plot);
    const isNear =
      point.y > plot.top - HOVER_REACH && point.y < plot.bottom + HOVER_REACH;
    if (!isNear) {
      close();
      return;
    }
    const place = plot.placeInPlot(plot.restingPlaceAt(point));
    aim(plot.placeOf(plot.indexOf(place)), "pointed");
  }

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse" || shown === null || press !== null)
      return;
    const { plot } = shown;
    const from = pointOf(event, plot);
    press = {
      id: event.pointerId,
      from,
      at: from,
      movedAt: event.timeStamp,
      rest: null,
      start:
        pose === "grown"
          ? (painter.grownAt(plot, from) ?? plot.placeAt(from))
          : plot.restingPlaceAt(from),
      isPicking: false,
    };
    holdTimer = setTimeout(pick, HOLD_MS);
  }

  function onPointerMove(event: PointerEvent) {
    if (shown === null) return;
    if (event.pointerType === "mouse") {
      hover(event, shown.plot);
      return;
    }
    if (press?.id !== event.pointerId) return;
    if (event.timeStamp - press.movedAt > LIFT_MS)
      press.rest = { at: press.at, until: event.timeStamp };
    press.movedAt = event.timeStamp;
    press.at = pointOf(event, shown.plot);
    const across = Math.abs(press.at.x - press.from.x);
    const along = Math.abs(press.at.y - press.from.y);
    if (press.isPicking || (across > SIDEWAYS_PX && across > along)) pick();
  }

  function onPointerUp(event: PointerEvent) {
    if (press?.id !== event.pointerId) return;
    const { rest, at } = press;
    if (
      rest !== null &&
      event.timeStamp - rest.until < LIFT_MS &&
      Math.hypot(rest.at.x - at.x, rest.at.y - at.y) < LIFT_PX
    )
      press.at = rest.at;
    pick();
    press = null;
    if (shown === null) return;
    const { plot } = shown;
    aim(
      plot.placeOf(plot.indexOf({ column: column.target, row: row.target })),
      "grown",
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
    const { plot, picked } = shown;
    const last = plot.count - 1;
    const from = pose !== null && picked !== null ? picked : last;
    const step = plot.steps[event.key];
    const target =
      step === undefined
        ? { Home: 0, End: last }[event.key]
        : clamp(from + step, 0, last);
    if (event.key === "Escape") close();
    if (target === undefined) return;
    event.preventDefault();
    aim(plot.placeOf(target), "pointed");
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
    show(next: Shown<Plot>) {
      shown = next;
      scale = svg.getBoundingClientRect().width / next.plot.width;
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
