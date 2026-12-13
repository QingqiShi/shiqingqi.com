import { annualisedReturnPct } from "./annualised-return-pct.ts";
import type { InvestmentCase } from "./decisions-schema.ts";
import type { TrackedCase } from "./load-current-cases.ts";

/** A scenario with the yearly return that it means from `price` on `today`. */
function scenarioView(
  price: number,
  target: number,
  by: string,
  today: string,
) {
  return {
    price: target,
    by,
    annualisedReturnPct: annualisedReturnPct(price, target, today, by),
  };
}

/** The scenarios of a case, each with the yearly return it means from `price`; every return is null when there is no price. */
export function scenariosFrom(
  row: InvestmentCase,
  price: number | null,
  today: string,
) {
  const view = (target: number, by: string) =>
    price === null
      ? { price: target, by, annualisedReturnPct: null }
      : scenarioView(price, target, by, today);
  return {
    downside: view(row.downsidePrice, row.downsideBy),
    base: view(row.basePrice, row.baseBy),
    upside: view(row.upsidePrice, row.upsideBy),
  };
}

/** A case version as the agents read it, with its scenarios as yearly returns from `price`. */
export function caseRecord(
  row: InvestmentCase,
  price: number | null,
  today: string,
) {
  return {
    id: row.id,
    symbol: row.symbol,
    version: row.version,
    decision: row.decision,
    writtenAt: row.writtenAt.toISOString(),
    writtenBy: row.writtenBy,
    teamSessionId: row.teamSessionId,
    marketBelieves: row.marketBelieves,
    whyWrong: row.whyWrong,
    edgeKind: row.edgeKind,
    views: row.views,
    proof: row.proof,
    proofBy: row.proofBy,
    wrongIf: row.wrongIf,
    scenarios: scenariosFrom(row, price, today),
    confidence: row.confidence,
    mainRisk: row.mainRisk,
    bearCase: row.bearCase,
    bearAnswer: row.bearAnswer,
    passReason: row.passReason,
    priceAtWriting: row.priceAtWriting,
    priceDate: row.priceDate,
    outcome:
      row.outcome === null
        ? null
        : {
            result: row.outcome,
            note: row.outcomeNote,
            at: row.outcomeAt?.toISOString() ?? null,
          },
  };
}

/** A case version as `write_case` and `score_case` answer it: its scenarios are yearly returns from the price it was written at, from that price's date. */
export function writtenCase(row: InvestmentCase) {
  return caseRecord(row, row.priceAtWriting, row.priceDate);
}

/** A tracked case as the agents read it: no weight or quantity of the fund. */
export function trackedRecord(entry: TrackedCase, today: string) {
  return {
    ...caseRecord(entry.row, entry.latestInUnitsWritten, today),
    latestClose: entry.latest,
    returnSinceWrittenPct: entry.returnSinceWrittenPct,
    sp500ReturnSinceWrittenPct: entry.sp500ReturnSinceWrittenPct,
  };
}
