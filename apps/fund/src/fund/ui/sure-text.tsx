"use client";

import { t } from "@tuja/i18n";
import { formatPercent } from "./format-percent.ts";

/** How sure the manager is of a view or a case; `confidence` is from 0 to 1. */
export function SureText({ confidence }: { confidence: number }) {
  return t({ en: "{pct} sure", zh: "把握 {pct}" }).replace(
    "{pct}",
    formatPercent(confidence * 100, { digits: 0 }),
  );
}
