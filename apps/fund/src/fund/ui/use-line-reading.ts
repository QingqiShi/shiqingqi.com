import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

/** A finger that rests this long, or that moves this far sideways, reads the line. Until then it may tap or scroll the page. */
const TAP = { pixels: 6, ms: 300 };
/** How far past the last point a pointer still reads it. */
const REACH = 16;

function nearestIndex(xs: readonly number[], x: number): number {
  let best = 0;
  for (let index = 1; index < xs.length; index += 1) {
    if (Math.abs(xs[index] - x) < Math.abs(xs[best] - x)) best = index;
  }
  return best;
}

/**
 * How the user reads a line whose points stand at `xs`: by pointing, by
 * dragging or holding a finger, or with the arrow keys, as on a slider. A
 * finger that only taps, or that scrolls the page, reads nothing. Returns the
 * handlers for the focusable box that starts where the line does. `onActive`
 * receives the point's index, and null when the reading ends.
 */
export function useLineReading({
  xs,
  active,
  onActive,
  onTap,
}: {
  xs: readonly number[];
  active: number | null;
  onActive: (index: number | null) => void;
  /** What a tap or a click on the box does. */
  onTap?: () => void;
}) {
  const pressRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const holdRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(holdRef.current);
    },
    [],
  );
  const last = xs.length - 1;
  const pickAt = (box: DOMRect, clientX: number) => {
    const x = clientX - box.left;
    onActive(x > xs[last] + REACH ? null : nearestIndex(xs, x));
  };
  const stopHold = () => {
    clearTimeout(holdRef.current);
    holdRef.current = undefined;
  };
  const end = () => {
    stopHold();
    pressRef.current = null;
    onActive(null);
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const { clientX: x, clientY: y, timeStamp: at } = event;
      pressRef.current = { x, y, at };
      const box = event.currentTarget.getBoundingClientRect();
      if (event.pointerType !== "touch") {
        pickAt(box, x);
        return;
      }
      stopHold();
      holdRef.current = setTimeout(() => {
        holdRef.current = undefined;
        pickAt(box, x);
      }, TAP.ms);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const press = pressRef.current;
      if (
        holdRef.current !== undefined &&
        press !== null &&
        Math.abs(event.clientX - press.x) < TAP.pixels
      ) {
        return;
      }
      stopHold();
      pickAt(event.currentTarget.getBoundingClientRect(), event.clientX);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const press = pressRef.current;
      stopHold();
      if (
        press !== null &&
        event.button === 0 &&
        event.timeStamp - press.at < TAP.ms &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) <
          TAP.pixels
      ) {
        onTap?.();
      }
    },
    onPointerLeave: end,
    onPointerCancel: end,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const step = event.key === "ArrowLeft" ? -1 : 1;
        onActive(Math.min(Math.max((active ?? last) + step, 0), last));
      } else if (event.key === "Escape") {
        onActive(null);
      }
    },
    onBlur: () => {
      onActive(null);
    },
  };
}
