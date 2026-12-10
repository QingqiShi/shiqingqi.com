import { useEffect, useLayoutEffect, useRef, type Ref } from "react";
import { scrollerOf } from "./scroller-of.ts";

export type TodoStep = "detail" | "fill" | "note" | "spinOff";

/** A button that leads to another step of the sheet. */
export interface StepLead {
  onClick: () => void;
  ref: Ref<HTMLButtonElement>;
}

/**
 * The buttons that lead from an item to its other steps. A new step opens
 * scrolled to its top, with the focus on the title of the sheet. Going back
 * to the detail step restores its earlier scroll position and focuses the
 * button that led away from it, if that button still exists.
 */
export function useStepLeads({
  isOpen,
  opening,
  step,
  onStep,
}: {
  isOpen: boolean;
  /** Increases each time the sheet opens. */
  opening: number;
  step: TodoStep;
  onStep: (step: TodoStep) => void;
}) {
  const titleRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLButtonElement>(null);
  const spinOffRef = useRef<HTMLButtonElement>(null);
  const detailScrollRef = useRef(0);
  const shownRef = useRef({ opening, step });
  const isOtherStep = (before: { opening: number; step: TodoStep }) =>
    isOpen && before.opening === opening && before.step !== step;

  useLayoutEffect(() => {
    if (!isOtherStep(shownRef.current)) return;
    const top = step === "detail" ? detailScrollRef.current : 0;
    scrollerOf(titleRef.current)?.scrollTo({ top, behavior: "instant" });
  });
  useEffect(() => {
    const before = shownRef.current;
    shownRef.current = { opening, step };
    if (!isOtherStep(before)) return;
    const lead =
      step === "detail"
        ? {
            detail: null,
            fill: fillRef.current,
            note: noteRef.current,
            spinOff: spinOffRef.current,
          }[before.step]
        : null;
    (lead ?? titleRef.current)?.focus({ preventScroll: true });
  });

  const goTo = (to: TodoStep) => {
    detailScrollRef.current = scrollerOf(titleRef.current)?.scrollTop ?? 0;
    onStep(to);
  };
  return {
    /** For the title of the sheet. */
    titleRef,
    leads: {
      fill: {
        onClick: () => {
          goTo("fill");
        },
        ref: fillRef,
      },
      note: {
        onClick: () => {
          goTo("note");
        },
        ref: noteRef,
      },
      spinOff: {
        onClick: () => {
          goTo("spinOff");
        },
        ref: spinOffRef,
      },
    },
  };
}
