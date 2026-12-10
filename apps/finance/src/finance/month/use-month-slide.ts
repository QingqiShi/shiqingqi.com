import { px } from "@tuja/ui/motion/px";
import { springOf, springRoles } from "@tuja/ui/motion/spring-roles";
import { useBinding } from "@tuja/ui/motion/use-binding";
import {
  useMotionEngine,
  useMotionValue,
} from "@tuja/ui/motion/use-motion-engine";
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { MonthKey } from "./month-bounds.ts";

/** The spring animation of everything that moves when the month changes. */
export const monthSpring = springOf(springRoles.move);

/** A short fade in place of a slide under reduced motion. */
const REDUCED_FADE = { duration: 0.2 };

/**
 * When `month` changes, slides the content of `ref` in by `distance` px
 * while it fades in. A later month comes in from the end and an earlier
 * month from the start. Another change restarts the slide from the same
 * side. Under reduced motion the content only fades.
 */
export function useMonthSlide(
  ref: RefObject<HTMLElement | null>,
  month: MonthKey,
  distance: number,
) {
  const engine = useMotionEngine();
  const shift = useMotionValue(engine, 0, { precision: 0.002 });
  const fade = (at: number) => String(1 - Math.min(Math.abs(at), 1) * 0.85);
  useBinding(ref, shift, {
    pose: (at) => ({
      translate: `${px(at * distance)} 0`,
      opacity: fade(at),
    }),
    reducedPose: (at) => ({ opacity: fade(at) }),
    rest: "clear",
  });
  const shownRef = useRef(month);
  useLayoutEffect(() => {
    const shown = shownRef.current;
    if (shown === month) return;
    shownRef.current = month;
    const direction = month > shown ? 1 : -1;
    shift.to(0, {
      from: direction,
      spring: monthSpring,
      reduced: REDUCED_FADE,
    });
  }, [month, shift]);
}
