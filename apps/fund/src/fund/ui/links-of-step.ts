import {
  CONCLUSION,
  type Reasoning,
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

interface HasWeakest {
  weakest: Pick<WeakestPoint, "from" | "step">;
}

export const isWeakestLink = (
  { weakest }: HasWeakest,
  { from, to }: Pick<ReasoningLink, "from" | "to">,
) => weakest.from === from && weakest.step === to;

export const isWeakestStep = ({ weakest }: HasWeakest, id: string) =>
  weakest.from === null && weakest.step === id;

/** What causes a step, and what it causes, in the order of the links. */
export function linksOfStep(
  reasoning: Reasoning,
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
