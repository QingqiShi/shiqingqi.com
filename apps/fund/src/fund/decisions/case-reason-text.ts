import type { CaseRecord } from "./case-record.ts";

/** The text that gives the reason for a case's decision. `caseReasonColumn` is the same rule in SQL. */
export function caseReasonText(entry: CaseRecord): string {
  switch (entry.decision) {
    case "own":
      return entry.bet ?? entry.whyWrong;
    case "watch":
      return entry.whyWatch ?? entry.whyWrong ?? entry.marketBelieves ?? "";
    case "pass":
      return entry.passReason;
  }
}
