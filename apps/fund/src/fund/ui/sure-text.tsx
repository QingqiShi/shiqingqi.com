"use client";

import { t } from "@tuja/i18n";
import type { Confidence } from "../decisions/confidence-levels.ts";
import { useConfidenceWord } from "./use-confidence-word.ts";

/** How sure the manager is of a view or a case. */
export function SureText({ confidence }: { confidence: Confidence }) {
  return t({ en: "{level} confidence", zh: "把握：{level}" }).replace(
    "{level}",
    useConfidenceWord(confidence),
  );
}
