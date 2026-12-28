import {
  CONCLUSION,
  type InvestmentView,
  type Reasoning,
} from "./decisions-schema.ts";

/** The map that a version of a view rests on. A version written before views had one gives its straight chain as a map: each step causes the next, and the last one leads to the conclusion. */
export function reasoningOf({
  name,
  version,
  reasoning,
  chain,
  weakestLink,
}: Pick<
  InvestmentView,
  "name" | "version" | "reasoning" | "chain" | "weakestLink"
>): Reasoning {
  if (reasoning !== null) {
    return {
      ...reasoning,
      steps: reasoning.steps.map((step) => ({ figure: null, ...step })),
      lines: reasoning.lines ?? [],
      ifWrong: reasoning.ifWrong ?? null,
    };
  }
  if (chain === null || weakestLink === null) {
    throw new Error(
      `Version ${String(version)} of the view ${name} has no reasoning.`,
    );
  }
  const idAt = (index: number) =>
    index < chain.length ? `step-${String(index + 1)}` : CONCLUSION;
  return {
    steps: chain.map(({ step, evidence, kind }, index) => ({
      id: idAt(index),
      label: step,
      area: null,
      figure: null,
      step,
      evidence,
      kind,
      push: null,
      view: null,
    })),
    links: chain.map((_, index) => ({
      from: idAt(index),
      to: idAt(index + 1),
      how: null,
    })),
    lines: [],
    ifWrong: null,
    weakest: {
      step: idAt(weakestLink.step - 1),
      from: null,
      why: weakestLink.why,
    },
    weighing: null,
  };
}
