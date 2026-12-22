"use client";

import { t } from "@tuja/i18n";
import type { CaseRecord } from "../decisions/case-record.ts";

/** The question that a case answers, as the title of its reason. */
export function CaseReasonTitle({
  decision,
  isHeld,
}: {
  decision: CaseRecord["decision"];
  isHeld: boolean;
}) {
  switch (decision) {
    case "own":
      return isHeld
        ? t({ en: "Why we own it", zh: "为什么持有" })
        : t({ en: "Why we want to buy it", zh: "为什么想买" });
    case "watch":
      return t({ en: "Why we watch it", zh: "为什么关注" });
    case "pass":
      return t({ en: "Why we passed on it", zh: "为什么放弃" });
  }
}
