import { annualisedReturnPct } from "./annualised-return-pct.ts";
import type { CaseCondition, InvestmentCase } from "./decisions-schema.ts";
import type { TrackedCase } from "./load-current-cases.ts";

/** A price scenario, with the yearly return that it means from the price it is read against; null when there is no such price. */
interface ScenarioRecord {
  price: number;
  by: string;
  annualisedReturnPct: number | null;
}

export interface ScenariosRecord {
  downside: ScenarioRecord;
  base: ScenarioRecord;
  upside: ScenarioRecord;
}

interface CaseOutcome {
  result: "right" | "wrong";
  note: string | null;
  at: string | null;
}

interface CaseRecordBase {
  id: string;
  symbol: string;
  version: number;
  writtenAt: string;
  writtenBy: string;
  teamSessionId: string | null;
  /** One sentence for the investor: why the fund owns, watches or passed on the stock. Null on a version written before cases had one. */
  conclusion: string | null;
  /** The latest close that the server had when the case was written, and its date. */
  priceAtWriting: number;
  priceDate: string;
}

/** Why the fund owns a stock, or should buy it, and how sure the portfolio manager is. */
export interface OwnCaseRecord extends CaseRecordBase {
  decision: "own";
  marketBelieves: string;
  whyWrong: string;
  edgeKind: NonNullable<InvestmentCase["edgeKind"]>;
  views: string[];
  proof: string;
  proofBy: string;
  wrongIf: CaseCondition[];
  scenarios: ScenariosRecord;
  confidence: number;
  mainRisk: string;
  bearCase: string | null;
  bearAnswer: string | null;
  outcome: CaseOutcome | null;
}

/** The fields of a case to own that a watch or pass version written before each kind had its own fields carries, each only where it has a value. */
interface EarlierCaseFields {
  marketBelieves?: string;
  whyWrong?: string;
  edgeKind?: NonNullable<InvestmentCase["edgeKind"]>;
  proof?: string;
  proofBy?: string;
  wrongIf?: CaseCondition[];
  mainRisk?: string;
  bearCase?: string;
  bearAnswer?: string;
  outcome?: CaseOutcome;
}

/** Why a stock the fund does not own could earn a place in it, and what would make the portfolio manager buy it or drop it. */
interface WatchCaseRecord extends CaseRecordBase, EarlierCaseFields {
  decision: "watch";
  /** Null on a version written before watch cases had their own fields. */
  whyWatch: string | null;
  /** Null on a version written before watch cases had their own fields. */
  waitingFor: CaseCondition[] | null;
  views: string[];
  scenarios: ScenariosRecord | null;
  confidence: number | null;
}

/** Why the fund does not own a stock, and what would end that reason. */
interface PassCaseRecord extends CaseRecordBase, EarlierCaseFields {
  decision: "pass";
  passReason: string;
  /** Null on a version written before pass cases had their own fields. */
  lookAgainIf: string[] | null;
  /** Only on a version written before pass cases had their own fields. */
  views?: string[];
  scenarios?: ScenariosRecord;
  confidence?: number;
}

/** A case version as the agents read it, in the shape of its decision. */
export type CaseRecord = OwnCaseRecord | WatchCaseRecord | PassCaseRecord;

/** How a stock moved since its case was written. */
interface CaseTracking {
  latestClose: { close: number; date: string } | null;
  returnSinceWrittenPct: number | null;
  sp500ReturnSinceWrittenPct: number | null;
}

export type TrackedCaseRecord = CaseRecord & CaseTracking;

/** The scenarios of a case, each with the yearly return it means from `price`; every return is null when there is no price. Null when the case has no scenarios. */
export function scenariosFrom(
  row: InvestmentCase,
  price: number | null,
  today: string,
): ScenariosRecord | null {
  const {
    downsidePrice,
    downsideBy,
    basePrice,
    baseBy,
    upsidePrice,
    upsideBy,
  } = row;
  if (
    downsidePrice === null ||
    downsideBy === null ||
    basePrice === null ||
    baseBy === null ||
    upsidePrice === null ||
    upsideBy === null
  ) {
    return null;
  }
  const view = (target: number, by: string): ScenarioRecord => ({
    price: target,
    by,
    annualisedReturnPct:
      price === null ? null : annualisedReturnPct(price, target, today, by),
  });
  return {
    downside: view(downsidePrice, downsideBy),
    base: view(basePrice, baseBy),
    upside: view(upsidePrice, upsideBy),
  };
}

function outcomeOf(row: InvestmentCase): CaseOutcome | null {
  return row.outcome === null
    ? null
    : {
        result: row.outcome,
        note: row.outcomeNote,
        at: row.outcomeAt?.toISOString() ?? null,
      };
}

function baseOf(row: InvestmentCase): CaseRecordBase {
  return {
    id: row.id,
    symbol: row.symbol,
    version: row.version,
    writtenAt: row.writtenAt.toISOString(),
    writtenBy: row.writtenBy,
    teamSessionId: row.teamSessionId,
    conclusion: row.conclusion,
    priceAtWriting: row.priceAtWriting,
    priceDate: row.priceDate,
  };
}

/** A field that the database requires of a case with the row's decision. */
function required<T>(row: InvestmentCase, value: T | null, field: string): T {
  if (value === null) {
    throw new Error(
      `Version ${String(row.version)} of the ${row.symbol} case says ${row.decision} and has no ${field}.`,
    );
  }
  return value;
}

function earlierFields(row: InvestmentCase): EarlierCaseFields {
  const outcome = outcomeOf(row);
  return {
    ...(row.marketBelieves === null
      ? {}
      : { marketBelieves: row.marketBelieves }),
    ...(row.whyWrong === null ? {} : { whyWrong: row.whyWrong }),
    ...(row.edgeKind === null ? {} : { edgeKind: row.edgeKind }),
    ...(row.proof === null ? {} : { proof: row.proof }),
    ...(row.proofBy === null ? {} : { proofBy: row.proofBy }),
    ...(row.wrongIf === null ? {} : { wrongIf: row.wrongIf }),
    ...(row.mainRisk === null ? {} : { mainRisk: row.mainRisk }),
    ...(row.bearCase === null ? {} : { bearCase: row.bearCase }),
    ...(row.bearAnswer === null ? {} : { bearAnswer: row.bearAnswer }),
    ...(outcome === null ? {} : { outcome }),
  };
}

/** A case version as the agents read it, in the shape of its decision, with its scenarios as yearly returns from `price`. */
export function caseRecord(
  row: InvestmentCase,
  price: number | null,
  today: string,
): CaseRecord {
  const scenarios = scenariosFrom(row, price, today);
  if (row.decision === "own") {
    return {
      ...baseOf(row),
      decision: "own",
      marketBelieves: required(row, row.marketBelieves, "marketBelieves"),
      whyWrong: required(row, row.whyWrong, "whyWrong"),
      edgeKind: required(row, row.edgeKind, "edgeKind"),
      views: row.views,
      proof: required(row, row.proof, "proof"),
      proofBy: required(row, row.proofBy, "proofBy"),
      wrongIf: required(row, row.wrongIf, "wrongIf"),
      scenarios: required(row, scenarios, "scenarios"),
      confidence: required(row, row.confidence, "confidence"),
      mainRisk: required(row, row.mainRisk, "mainRisk"),
      bearCase: row.bearCase,
      bearAnswer: row.bearAnswer,
      outcome: outcomeOf(row),
    };
  }
  if (row.decision === "watch") {
    return {
      ...baseOf(row),
      ...earlierFields(row),
      decision: "watch",
      whyWatch: row.watchReason,
      waitingFor: row.waitingFor,
      views: row.views,
      scenarios,
      confidence: row.confidence,
    };
  }
  return {
    ...baseOf(row),
    ...earlierFields(row),
    decision: "pass",
    passReason: required(row, row.passReason, "passReason"),
    lookAgainIf: row.lookAgainIf,
    ...(row.views.length === 0 ? {} : { views: row.views }),
    ...(scenarios === null ? {} : { scenarios }),
    ...(row.confidence === null ? {} : { confidence: row.confidence }),
  };
}

/** A case version as the tools that write or score it answer it: its scenarios are yearly returns from the price it was written at, from that price's date. */
export function writtenCase(row: InvestmentCase): CaseRecord {
  return caseRecord(row, row.priceAtWriting, row.priceDate);
}

/** A tracked case as the agents read it: no weight or quantity of the fund. */
export function trackedRecord(
  entry: TrackedCase,
  today: string,
): TrackedCaseRecord {
  return {
    ...caseRecord(entry.row, entry.latestInUnitsWritten, today),
    latestClose: entry.latest,
    returnSinceWrittenPct: entry.returnSinceWrittenPct,
    sp500ReturnSinceWrittenPct: entry.sp500ReturnSinceWrittenPct,
  };
}

/** Case records grouped by decision. */
export function byDecision<T extends CaseRecord>(records: readonly T[]) {
  return {
    own: records.filter((record) => record.decision === "own"),
    watch: records.filter((record) => record.decision === "watch"),
    pass: records.filter((record) => record.decision === "pass"),
  };
}
