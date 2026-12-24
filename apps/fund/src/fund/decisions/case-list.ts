import type { CaseRecord, TrackedCaseRecord } from "./case-record.ts";
import type { ValuedCaseRecord } from "./with-expected-returns.ts";

type ReadCase = ValuedCaseRecord<TrackedCaseRecord>;

/** Every date on which something in the case is due to be checked, the earliest first. */
function checkDates(record: CaseRecord): string[] {
  const dates =
    record.decision === "own"
      ? [...record.wrongIf.map(({ checkBy }) => checkBy), record.proofBy]
      : record.decision === "watch"
        ? (record.waitingFor ?? []).map(({ checkBy }) => checkBy)
        : [];
  return [...new Set(dates.filter((date) => date !== null))].sort();
}

/**
 * The figures of a case to own or a watch case, to compare stocks by. Its
 * conclusion and its views are left out on purpose: with them, the portfolio
 * manager replaced cases that it had not read.
 */
function listedCase(record: ReadCase) {
  return {
    symbol: record.symbol,
    version: record.version,
    writtenAt: record.writtenAt,
    confidence: record.confidence ?? null,
    mainRisk: record.mainRisk ?? null,
    expectedReturn: record.expectedReturn,
    checkDates: checkDates(record),
    latestClose: record.latestClose,
    returnSinceWrittenPct: record.returnSinceWrittenPct,
    sp500ReturnSinceWrittenPct: record.sp500ReturnSinceWrittenPct,
  };
}

/** A pass case in one table row, because pass cases are kept and only grow in number. */
function passRow(record: ReadCase) {
  return {
    symbol: record.symbol,
    written: record.priceDate,
    returnPct: record.returnSinceWrittenPct,
    sp500Pct: record.sp500ReturnSinceWrittenPct,
  };
}

/** The list of the stocks' current cases, grouped by decision. */
export function caseList(records: readonly ReadCase[]) {
  const of = (decision: CaseRecord["decision"]) =>
    records.filter((record) => record.decision === decision);
  return {
    own: of("own").map(listedCase),
    watch: of("watch").map(listedCase),
    pass: of("pass").map(passRow),
  };
}

/** One line for a version that is not the current one: enough to choose it by, and to score it. */
export function caseVersionLine(record: CaseRecord) {
  return {
    version: record.version,
    id: record.id,
    decision: record.decision,
    writtenAt: record.writtenAt,
    conclusion: record.conclusion,
    ...(record.decision === "own"
      ? { proofBy: record.proofBy, outcome: record.outcome?.result ?? null }
      : {}),
  };
}
