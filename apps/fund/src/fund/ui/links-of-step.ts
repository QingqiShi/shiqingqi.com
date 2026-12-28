import {
  CONCLUSION,
  type CauseMap,
  type ReasoningLink,
  type ReasoningStep,
  type WeakestPoint,
} from "../decisions/decisions-schema.ts";

/** One end of a link: the step there, or null for the conclusion. */
export interface LinkedStep {
  step: ReasoningStep | null;
  how: string | null;
  isWeakest: boolean;
}

/** A map that a page shows: that of a view, or that of what would turn it round, which has no weakest point. */
export interface ShownMap extends CauseMap {
  weakest: WeakestPoint | null;
}

interface HasWeakest {
  weakest: Pick<WeakestPoint, "from" | "step"> | null;
}

export const isWeakestLink = (
  { weakest }: HasWeakest,
  { from, to }: Pick<ReasoningLink, "from" | "to">,
) => weakest !== null && weakest.from === from && weakest.step === to;

export const isWeakestStep = ({ weakest }: HasWeakest, id: string) =>
  weakest !== null && weakest.from === null && weakest.step === id;

/** What causes a step, and what it causes, in the order of the links. */
export function linksOfStep(
  reasoning: ShownMap,
  id: string,
): { causes: LinkedStep[]; effects: LinkedStep[] } {
  const { steps, links } = reasoning;
  const linked = (link: ReasoningLink, end: string): LinkedStep[] => {
    const step = steps.find((other) => other.id === end) ?? null;
    return step === null && end !== CONCLUSION
      ? []
      : [{ step, how: link.how, isWeakest: isWeakestLink(reasoning, link) }];
  };
  return {
    causes: links
      .filter(({ to }) => to === id)
      .flatMap((link) => linked(link, link.from)),
    effects: links
      .filter(({ from }) => from === id)
      .flatMap((link) => linked(link, link.to)),
  };
}
