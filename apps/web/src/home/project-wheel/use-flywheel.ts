import { prefersReducedMotion } from "@tuja/ui/motion/prefers-reduced-motion";
import { px } from "@tuja/ui/motion/px";
import { useEffect, useRef, useState, type RefObject } from "react";
import { onLanding } from "../on-landing.ts";
import { createFlywheel, throwDistance } from "./create-flywheel.ts";
import { touchesRim } from "./touches-rim.ts";

const ENTRY_SPEED = 12;
/** A flick is short, so the wheel takes a little more from it than its speed. */
const THROW_GAIN = 1.6;
/** A press that moves less than this is a click, in CSS pixels. */
const CLICK_SLOP = 6;
/** Where a mouse or a pen turns the wheel about its hub: parts of the radius, to the side and in any direction. */
const POINTER_SIDE = 0.62;
const POINTER_RIM = 0.72;
/** A finger that rests this long before it lifts does not throw the wheel. */
const THROW_WINDOW_MS = 80;

const wrap = (value: number, count: number) =>
  ((value % count) + count) % count;

/** The distance from the index mark at the top, in slots, between -count / 2 and count / 2. */
function offsetFromIndex(slot: number, position: number, count: number) {
  return wrap(slot - position + count / 2, count) - count / 2;
}

interface Refs {
  root: RefObject<HTMLElement | null>;
  wheel: RefObject<HTMLElement | null>;
  rim: RefObject<SVGSVGElement | null>;
  icons: RefObject<(HTMLElement | null)[]>;
}

/**
 * Turns the wheel of projects: a drag on the rim or across the middle, a throw,
 * a click on an icon, the arrow keys, and a sideways swipe on a trackpad.
 */
export function useFlywheel(count: number, { root, wheel, rim, icons }: Refs) {
  /** The project under the index mark. It changes many times a second in a fast spin. */
  const [passing, setPassing] = useState(0);
  /** The project on which the wheel came to rest, or undefined while it turns. */
  const [settled, setSettled] = useState<number>();
  const [isTouched, setIsTouched] = useState(false);
  const apiRef = useRef<{
    turnTo: (slot: number) => void;
    turnBy: (slots: number) => void;
  }>(undefined);

  useEffect(() => {
    const rootElement = root.current;
    const wheelElement = wheel.current;
    if (!rootElement || !wheelElement) return;
    const abort = new AbortController();
    const { signal } = abort;
    const flywheel = createFlywheel();
    let frame = 0;
    let last = 0;
    let shown = 0;
    let radius = 0;

    const paint = () => {
      const { position } = flywheel;
      const slotAngle = 360 / count;
      if (rim.current) {
        rim.current.style.rotate = `${(-position * slotAngle).toFixed(3)}deg`;
      }
      icons.current.forEach((icon, slot) => {
        if (!icon) return;
        const offset = offsetFromIndex(slot, position, count);
        const angle = (offset * 2 * Math.PI) / count;
        const near = Math.max(0, 1 - Math.abs(offset));
        const lit = near * near * (3 - 2 * near);
        icon.style.translate = `${px(Math.sin(angle) * radius)} ${px(-Math.cos(angle) * radius)}`;
        icon.style.scale = String(1 + lit * 0.5);
        const [rest, light] = icon.children;
        if (rest instanceof SVGElement) rest.style.opacity = String(1 - lit);
        if (light instanceof SVGElement) light.style.opacity = String(lit);
      });
      const slot = wrap(Math.round(position), count);
      if (slot !== shown) {
        shown = slot;
        setPassing(slot);
      }
    };

    const run = (now: number) => {
      flywheel.advance((now - last) / 1000);
      last = now;
      paint();
      if (flywheel.isResting) {
        flywheel.jump(Math.round(flywheel.position));
        paint();
        frame = 0;
        skipEntry();
        setSettled(shown);
        return;
      }
      frame = requestAnimationFrame(run);
    };
    const start = () => {
      setSettled(undefined);
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(run);
    };
    const turnTo = (goal: number) => {
      skipEntry();
      if (prefersReducedMotion()) {
        flywheel.jump(goal);
        paint();
        setSettled(shown);
        return;
      }
      flywheel.seek(goal);
      start();
    };
    const turnToSlot = (slot: number) => {
      const from = Math.round(flywheel.position);
      turnTo(from + Math.round(offsetFromIndex(slot, from, count)));
    };
    apiRef.current = {
      turnTo: (slot) => {
        turnToSlot(slot);
      },
      turnBy: (slots) => {
        turnTo(Math.round(flywheel.position) + slots);
      },
    };

    const sizeObserver = new ResizeObserver(() => {
      radius = wheelElement.clientWidth / 2;
      paint();
    });
    sizeObserver.observe(wheelElement);

    /** The wheel waits turned away, and spins in when the page comes to rest on it. */
    let isWaiting = !prefersReducedMotion();
    let isSpinningIn = false;
    const turnAway = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      isSpinningIn = false;
      isWaiting = true;
      flywheel.jump(-throwDistance(ENTRY_SPEED));
      setSettled(undefined);
      paint();
    };
    const skipEntry = () => {
      isWaiting = false;
      isSpinningIn = false;
    };
    if (isWaiting) turnAway();
    const stopWatching = onLanding(rootElement, {
      land: () => {
        if (isWaiting) {
          isWaiting = false;
          isSpinningIn = true;
          flywheel.throw(ENTRY_SPEED);
          start();
        } else if (flywheel.isResting) {
          setSettled(shown);
        }
      },
      // Who left before the end sees all of it the next time.
      leave: () => {
        if (isSpinningIn) turnAway();
      },
    });

    let drag:
      | {
          id: number;
          x: number;
          y: number;
          onRim: boolean;
          /** Where the press began, and how that lies to the hub. */
          start: { x: number; y: number; hubX: number; hubY: number };
          /** What a finger does, from its first move: it turns the wheel, or it scrolls. */
          turns?: boolean;
          isMoving: boolean;
          trail: { at: number; position: number }[];
        }
      | undefined;
    let hasJustDragged = false;
    /** A finger turns the wheel along the rim, and sideways elsewhere. Any other way, it scrolls. */
    const turnsWheel = (
      { onRim, start }: NonNullable<typeof drag>,
      to: { clientX: number; clientY: number },
    ) => {
      const dx = to.clientX - start.x;
      const dy = to.clientY - start.y;
      return onRim
        ? Math.abs(start.hubX * dy - start.hubY * dx) >
            Math.abs(start.hubX * dx + start.hubY * dy)
        : Math.abs(dx) > Math.abs(dy);
    };
    const toHub = (event: PointerEvent) => {
      const box = wheelElement.getBoundingClientRect();
      return {
        x: event.clientX - box.left - box.width / 2,
        y: event.clientY - box.top - box.height / 2,
      };
    };

    rootElement.addEventListener(
      "pointerdown",
      (event) => {
        hasJustDragged = false;
        if (event.button !== 0 || drag) return;
        if (
          event.target instanceof Element &&
          event.target.closest("[data-wheel-still]")
        ) {
          return;
        }
        const { x, y } = toHub(event);
        const screen = rootElement.getBoundingClientRect();
        const middle = event.clientX - x;
        const onRim =
          event.pointerType === "touch"
            ? touchesRim(
                { x, y },
                {
                  radius,
                  left: screen.left - middle,
                  right: screen.right - middle,
                },
              )
            : Math.hypot(x, y) > radius * POINTER_RIM ||
              Math.abs(x) > radius * POINTER_SIDE;
        drag = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          onRim,
          start: { x: event.clientX, y: event.clientY, hubX: x, hubY: y },
          isMoving: false,
          trail: [],
        };
      },
      { signal },
    );
    rootElement.addEventListener(
      "pointermove",
      (event) => {
        if (drag?.id !== event.pointerId) return;
        const moved = Math.hypot(
          event.clientX - drag.x,
          event.clientY - drag.y,
        );
        if (!drag.isMoving) {
          if (moved < CLICK_SLOP) return;
          if (event.pointerType === "touch") {
            drag.turns = drag.turns ?? turnsWheel(drag, event);
            if (!drag.turns) {
              drag = undefined;
              return;
            }
          }
          drag.isMoving = true;
          rootElement.setPointerCapture(event.pointerId);
          setIsTouched(true);
          skipEntry();
          flywheel.hold();
          start();
        }
        const hub = toHub(event);
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        drag.x = event.clientX;
        drag.y = event.clientY;
        // On the rim the finger turns the wheel about its hub. Across the
        // middle that angle would jump, so there a swipe pushes the top edge.
        const distance = Math.max(Math.hypot(hub.x, hub.y), radius * 0.4);
        const along = drag.onRim
          ? (hub.x * dy - hub.y * dx) / distance / distance
          : dx / radius;
        flywheel.drag((-along * count) / (2 * Math.PI));
        drag.trail.push({ at: event.timeStamp, position: flywheel.position });
        drag.trail = drag.trail.filter(
          ({ at }) => event.timeStamp - at < THROW_WINDOW_MS,
        );
      },
      { signal },
    );
    // A finger that follows the rim turns the wheel, also where the rim runs up
    // and down. One that crosses the rim scrolls the page.
    rootElement.addEventListener(
      "touchmove",
      (event) => {
        if (!drag || event.touches.length > 1) return;
        drag.turns = drag.turns ?? turnsWheel(drag, event.touches[0]);
        if (drag.turns && drag.onRim && event.cancelable) {
          event.preventDefault();
        }
      },
      { signal, passive: false },
    );
    const release = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) return;
      const { isMoving, trail } = drag;
      drag = undefined;
      if (!isMoving) return;
      hasJustDragged = true;
      const first = trail.at(0);
      const last = trail.at(-1);
      const seconds = first && last ? (last.at - first.at) / 1000 : 0;
      const isFresh =
        seconds > 0 && last && event.timeStamp - last.at < THROW_WINDOW_MS;
      flywheel.throw(
        isFresh && first
          ? ((last.position - first.position) / seconds) * THROW_GAIN
          : 0,
      );
      start();
    };
    rootElement.addEventListener("pointerup", release, { signal });
    rootElement.addEventListener("pointercancel", release, { signal });
    // A drag that ends on an icon or on the link is not a click on it.
    rootElement.addEventListener(
      "click",
      (event) => {
        if (!hasJustDragged || event.detail === 0) return;
        hasJustDragged = false;
        event.preventDefault();
        event.stopPropagation();
      },
      { signal, capture: true },
    );

    let sideways = 0;
    let lastSideways = 0;
    rootElement.addEventListener(
      "wheel",
      (event) => {
        if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        event.preventDefault();
        setIsTouched(true);
        if (event.timeStamp - lastSideways > 160) sideways = 0;
        lastSideways = event.timeStamp;
        sideways = sideways * 0.7 + event.deltaX * 0.3;
        skipEntry();
        flywheel.throw(sideways * 0.16);
        start();
      },
      { signal, passive: false },
    );
    rootElement.addEventListener(
      "keydown",
      (event) => {
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
          event.key
        ];
        if (!by || !(event.target instanceof HTMLElement)) return;
        const button = event.target.closest("[data-wheel-icon]");
        const slot = icons.current.findIndex((icon) => icon === button);
        if (!button || slot < 0) return;
        event.preventDefault();
        setIsTouched(true);
        // From the focused icon, because the wheel can still be turning.
        const next = wrap(slot + by, count);
        turnToSlot(next);
        icons.current[next]?.focus({ preventScroll: true });
      },
      { signal },
    );

    return () => {
      abort.abort();
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      stopWatching();
    };
  }, [count, icons, rim, root, wheel]);

  return {
    passing,
    settled,
    isTouched,
    /** Stays on a project that the visitor uses, also when the wheel has begun to leave it. */
    holdOn: (slot: number) => {
      setIsTouched(true);
      if (settled !== slot) apiRef.current?.turnTo(slot);
    },
    turnTo: (slot: number) => {
      setIsTouched(true);
      apiRef.current?.turnTo(slot);
    },
    turnBy: (slots: number) => {
      setIsTouched(true);
      apiRef.current?.turnBy(slots);
    },
    turnOn: () => {
      apiRef.current?.turnTo(wrap(passing + 1, count));
    },
  };
}
