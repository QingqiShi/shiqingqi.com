import { caseReasonText } from "../decisions/case-reason-text.ts";
import type { CaseRecord } from "../decisions/case-record.ts";
import { keyWords } from "./key-words.ts";

/** The texts of the team that `CaseReason` shows. */
export function caseReasonTexts(entry: CaseRecord): (string | null)[] {
  return [
    caseReasonText(entry),
    entry.marketBelieves ?? null,
    entry.bet ?? entry.whyWrong ?? null,
    entry.proof ?? null,
    entry.mainRisk === undefined ? null : keyWords(entry.mainRisk),
    entry.outcome?.note ?? null,
  ];
}
