import { useEffect, useLayoutEffect, useRef, type RefCallback } from "react";
import type { FormSheetState } from "./form-sheet.tsx";
import { scrollerOf } from "./scroller-of.ts";

export type TodoStep = "detail" | "fill" | "note" | "spinOff";

/** A button that leads to another step of the sheet. */
export interface StepLead {
  onClick: () => void;
  ref: RefCallback<HTMLElement>;
}

/**
 * The buttons that lead from the first step of a sheet to its other steps. A
 * new step opens scrolled to its top, with the focus on the title of the
 * sheet. Going back to the first step restores its earlier scroll position
 * and focuses the button that led away from it, if that button still exists.
 */
export function useStepLeads<Step extends string>({
  form: { isOpen, opening },
  first,
  step,
  onStep,
}: {
  form: Pick<FormSheetState, "isOpen" | "opening">;
  first: Step;
  step: Step;
  onStep: (step: Step) => void;
}) {
  const titleRef = useRef<HTMLSpanElement>(null);
  const leadsRef = useRef(new Map<Step, HTMLElement>());
  const firstScrollRef = useRef(0);
  const shownRef = useRef({ opening, step });
  const isOtherStep = (before: { opening: number; step: Step }) =>
    isOpen && before.opening === opening && before.step !== step;

  useLayoutEffect(() => {
    if (!isOtherStep(shownRef.current)) return;
    const top = step === first ? firstScrollRef.current : 0;
    scrollerOf(titleRef.current)?.scrollTo({ top, behavior: "instant" });
  });
  useEffect(() => {
    const before = shownRef.current;
    shownRef.current = { opening, step };
    if (!isOtherStep(before)) return;
    const lead = step === first ? leadsRef.current.get(before.step) : undefined;
    (lead ?? titleRef.current)?.focus({ preventScroll: true });
  });

  return {
    /** For the title of the sheet. */
    titleRef,
    leadTo: (to: Step): StepLead => ({
      onClick: () => {
        firstScrollRef.current = scrollerOf(titleRef.current)?.scrollTop ?? 0;
        onStep(to);
      },
      ref: (element) => {
        if (element === null) leadsRef.current.delete(to);
        else leadsRef.current.set(to, element);
      },
    }),
  };
}
