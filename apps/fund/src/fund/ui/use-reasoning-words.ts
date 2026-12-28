import { t } from "@tuja/i18n";
import type { ReasoningStep } from "../decisions/decisions-schema.ts";
import { MARKET_VIEW } from "../runner/runner-tool-inputs.ts";

/** The words for what a map marks: which way a step pushes, what kind it is, and the weakest point. */
export function useReasoningWords(viewName: string) {
  const market = {
    up: t({ en: "Lifts share prices", zh: "推高股市" }),
    down: t({ en: "Presses on share prices", zh: "压低股市" }),
  };
  const other = {
    up: t({ en: "For the conclusion", zh: "支持结论" }),
    down: t({ en: "Against the conclusion", zh: "反对结论" }),
  };
  const mixed = t({ en: "Works both ways", zh: "两边都有" });
  const kind: Record<ReasoningStep["kind"], string> = {
    fact: t({ en: "Fact", zh: "事实" }),
    judgement: t({ en: "Judgement", zh: "判断" }),
  };
  const push: Record<NonNullable<ReasoningStep["push"]>, string> = {
    ...(viewName === MARKET_VIEW ? market : other),
    mixed,
  };
  return {
    kind,
    push,
    weakest: t({ en: "Weakest point", zh: "最薄弱的一环" }),
    conclusion: t({ en: "Conclusion", zh: "结论" }),
    /** The end of the map of what would turn the conclusion round. */
    instead: t({ en: "If this happens", zh: "如果这样，结论就变成" }),
    why: t({ en: "Why it happens", zh: "为什么会这样" }),
    next: t({ en: "What follows", zh: "接着会怎样" }),
    evidence: t({ en: "Evidence", zh: "依据" }),
    mayBeWrong: t({ en: "Why it may be wrong", zh: "可能出错的原因" }),
    weakestMayBeWrong: t({
      en: "Why the weakest point may be wrong",
      zh: "最薄弱的一环为什么可能出错",
    }),
  };
}

export type ReasoningWords = ReturnType<typeof useReasoningWords>;
