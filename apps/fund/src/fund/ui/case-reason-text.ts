import type { CaseRecord } from "../decisions/case-record.ts";
import { keyWords } from "./key-words.ts";

/** The text that gives the reason for a case's decision. */
export function caseReasonText(entry: CaseRecord): string {
  switch (entry.decision) {
    case "own":
      return entry.whyWrong;
    case "watch":
      return entry.whyWatch ?? entry.whyWrong ?? entry.marketBelieves ?? "";
    case "pass":
      return entry.passReason;
  }
}

/** The texts of the team that `CaseReason` shows. */
export function caseReasonTexts(entry: CaseRecord): (string | null)[] {
  return [
    caseReasonText(entry),
    entry.marketBelieves ?? null,
    entry.whyWrong ?? null,
    entry.proof ?? null,
    entry.mainRisk === undefined ? null : keyWords(entry.mainRisk),
    entry.outcome?.note ?? null,
  ];
}
