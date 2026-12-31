import { t } from "@tuja/i18n";
import type { Confidence } from "../decisions/confidence-levels.ts";

/** A level of confidence in one word. */
export function useConfidenceWord(confidence: Confidence): string {
  const words = {
    low: t({ en: "Low", zh: "低" }),
    medium: t({ en: "Medium", zh: "中" }),
    high: t({ en: "High", zh: "高" }),
  };
  return words[confidence];
}
