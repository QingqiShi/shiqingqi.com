import { springOf, springRoles } from "@tuja/ui/motion/spring-roles";
import { useBinding } from "@tuja/ui/motion/use-binding";
import {
  useMotionEngine,
  useMotionValue,
} from "@tuja/ui/motion/use-motion-engine";
import { useEffect, useEffectEvent, type RefObject } from "react";

/** How far the card leans to the mouse, in degrees. */
const MAX_LEAN = 11;
/** How far from the card the mouse still moves it, in widths of the card. */
const REACH = 1.5;
/** A press that moves less than this is a click, in CSS pixels. */
const CLICK_SLOP = 6;
/** Degrees a second at which a finger throws the card over. */
const FLICK_SPEED = 150;
/** A finger that rests this long before it lifts does not throw the card. */
const FLICK_WINDOW_MS = 80;

/** 1 when the front faces the visitor, and -1 when the back does. */
const facing = (angle: number) => Math.cos((angle * Math.PI) / 180);

interface CardParts {
  /** The place of the card, which does not move. */
  stage: RefObject<HTMLElement | null>;
  card: RefObject<HTMLElement | null>;
  front: RefObject<HTMLElement | null>;
  back: RefObject<HTMLElement | null>;
}

interface CardState {
  isShown: boolean;
  isTurned: boolean;
  onTurn: () => void;
}

/** Leans the card to the mouse, and turns it over when somebody drags or flicks it sideways. */
export function useCardMotion(
  { stage, card, front, back }: CardParts,
  { isShown, isTurned, onTurn }: CardState,
) {
  const engine = useMotionEngine();
  const turn = useMotionValue(engine, 0, {
    spring: springOf(springRoles.aim),
    precision: 0.05,
  });
  const lean = { spring: springOf(springRoles.aim), precision: 0.01 };
  const leanX = useMotionValue(engine, 0, lean);
  const leanY = useMotionValue(engine, 0, lean);

  const tellTurn = useEffectEvent(onTurn);

  useBinding(card, [turn, leanX, leanY], {
    renderer: "frame",
    pose: (angle, x, y) => ({
      transform: `rotateX(${x.toFixed(3)}deg) rotateY(${(angle + y).toFixed(3)}deg)`,
    }),
    reducedPose: () => ({ transform: "none" }),
  });
  // Safari can show the far side of a card, mirrored, when it draws the card
  // without its GPU, whatever `backface-visibility` says.
  useBinding(front, turn, {
    renderer: "frame",
    pose: (angle) => ({
      visibility: facing(angle) > 0 ? "inherit" : "hidden",
    }),
    reducedPose: (angle) => ({
      visibility: facing(angle) > -1 ? "inherit" : "hidden",
      opacity: String((1 + facing(angle)) / 2),
    }),
  });
  useBinding(back, turn, {
    renderer: "frame",
    pose: (angle) => ({
      visibility: facing(angle) < 0 ? "inherit" : "hidden",
    }),
    reducedPose: (angle) => ({
      transform: "none",
      visibility: facing(angle) < 1 ? "inherit" : "hidden",
      opacity: String((1 - facing(angle)) / 2),
    }),
  });

  useEffect(() => {
    const isOver = Math.round(turn.target / 180) % 2 !== 0;
    if (isOver === isTurned) return;
    turn.to(isTurned ? turn.target - 180 : turn.target + 180, {
      reduced: { duration: 0.2 },
    });
  }, [isTurned, turn]);

  useEffect(() => {
    if (!isShown) return;
    const abort = new AbortController();
    const settle = () => {
      leanX.to(0);
      leanY.to(0);
    };
    document.addEventListener(
      "pointermove",
      (event) => {
        const box = stage.current?.getBoundingClientRect();
        if (!box || event.pointerType !== "mouse" || engine.reducedMotion) {
          return;
        }
        const x = (event.clientX - box.left - box.width / 2) / box.width;
        const y = (event.clientY - box.top - box.height / 2) / box.width;
        const distance = Math.hypot(x, y);
        // Full on the card, and less and less past its corners.
        const pull =
          (Math.min(distance, 0.7) / (distance || 1)) *
          Math.min(Math.max((REACH - distance) / (REACH - 0.9), 0), 1);
        leanX.to((-y * pull * MAX_LEAN) / 0.7);
        leanY.to((x * pull * MAX_LEAN) / 0.7);
      },
      { signal: abort.signal, passive: true },
    );
    document.documentElement.addEventListener("pointerleave", settle, {
      signal: abort.signal,
    });
    return () => {
      abort.abort();
      settle();
    };
  }, [isShown, engine, leanX, leanY, stage]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const abort = new AbortController();
    const { signal } = abort;
    let drag:
      | {
          id: number;
          x: number;
          y: number;
          /** The side that showed when the drag began, and the angle there. */
          rest: number;
          angle: number;
          isMoving: boolean;
          trail: { at: number; angle: number }[];
        }
      | undefined;
    let hasJustDragged = false;

    element.addEventListener(
      "pointerdown",
      (event) => {
        hasJustDragged = false;
        if (event.button !== 0 || drag) return;
        if (
          event.target instanceof Element &&
          event.target.closest("[data-card-control]")
        ) {
          return;
        }
        drag = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          rest: turn.target,
          angle: turn.get(),
          isMoving: false,
          trail: [{ at: event.timeStamp, angle: turn.get() }],
        };
      },
      { signal },
    );
    element.addEventListener(
      "pointermove",
      (event) => {
        if (drag?.id !== event.pointerId) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!drag.isMoving) {
          if (Math.hypot(dx, dy) < CLICK_SLOP) return;
          if (Math.abs(dx) < Math.abs(dy)) {
            drag = undefined;
            return;
          }
          drag.isMoving = true;
          element.setPointerCapture(event.pointerId);
        }
        const angle = drag.angle + (dx / element.clientWidth) * 180;
        drag.trail = [...drag.trail, { at: event.timeStamp, angle }].filter(
          ({ at }) => event.timeStamp - at < FLICK_WINDOW_MS,
        );
        if (!engine.reducedMotion) turn.set(angle);
      },
      { signal },
    );
    const release = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) return;
      const { isMoving, trail, rest } = drag;
      drag = undefined;
      if (!isMoving) return;
      hasJustDragged = true;
      const first = trail.at(0);
      const last = trail.at(-1);
      const seconds = first && last ? (last.at - first.at) / 1000 : 0;
      const isFresh =
        seconds > 0 && last && event.timeStamp - last.at < FLICK_WINDOW_MS;
      const velocity =
        isFresh && first ? (last.angle - first.angle) / seconds : 0;
      const turned = (last?.angle ?? rest) - rest;
      const isFlick = Math.abs(velocity) > FLICK_SPEED;
      const isOver =
        event.type === "pointerup" &&
        (isFlick ? velocity * turned > 0 : Math.abs(turned) > 90);
      turn.to(isOver ? rest + Math.sign(turned) * 180 : rest, {
        velocity,
        reduced: { duration: 0.2 },
      });
      if (isOver) tellTurn();
    };
    element.addEventListener("pointerup", release, { signal });
    element.addEventListener("pointercancel", release, { signal });
    element.addEventListener(
      "click",
      (event) => {
        if (!hasJustDragged || event.detail === 0) return;
        hasJustDragged = false;
        event.preventDefault();
        event.stopPropagation();
      },
      { signal, capture: true },
    );
    return () => {
      abort.abort();
    };
  }, [engine, turn, stage]);
}
