"use client";

import { t } from "@tuja/i18n";

/** The name of the text that a closed session left: its minutes or the portfolio manager's summary. */
export function ClosingTitle({ kind }: { kind: "minutes" | "summary" }) {
  return kind === "minutes"
    ? t({ en: "Minutes", zh: "会议纪要" })
    : t({ en: "Summary", zh: "工作小结" });
}

export function CouldNotWorkText() {
  return t({
    en: "The portfolio manager could not work in this session.",
    zh: "基金经理这次没能工作。",
  });
}
