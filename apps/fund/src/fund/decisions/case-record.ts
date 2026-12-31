import type { Confidence } from "./confidence-levels.ts";
import type { CaseCondition, InvestmentCase } from "./decisions-schema.ts";
import type { TrackedCase } from "./load-current-cases.ts";

/** A price scenario, in the share units of the day the case was written. */
interface ScenarioRecord {
  price: number;
  by: string;
}

export interface ScenariosRecord {
  /** The manager's judgement is wrong. */
  downside: ScenarioRecord;
  /** Things go as the market expects when the case is written. */
  base: ScenarioRecord;
  /** The manager's judgement is right. */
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

export type EdgeKind = NonNullable<InvestmentCase["edgeKind"]>;

interface OwnCaseFields extends CaseRecordBase {
  decision: "own";
  marketBelieves: string;
  views: string[];
  proof: string;
  proofBy: string;
  wrongIf: CaseCondition[];
  scenarios: ScenariosRecord;
  confidence: Confidence;
  mainRisk: string;
  bearCase: string | null;
  bearAnswer: string | null;
  outcome: CaseOutcome | null;
}

/** Why the fund owns a stock, or should buy it, and how sure the portfolio manager is. A version from before a case named its bet says why the market is wrong instead. */
type OwnCaseRecord = OwnCaseFields &
  (
    | { bet: string; whyWrong?: undefined; edgeKind?: undefined }
    | { bet?: undefined; whyWrong: string; edgeKind: EdgeKind }
  );

/** The fields of a case to own that a watch or pass version written before each kind had its own fields carries, each only where it has a value. */
interface EarlierCaseFields {
  bet?: undefined;
  marketBelieves?: string;
  whyWrong?: string;
  edgeKind?: EdgeKind;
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
  confidence: Confidence | null;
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
  confidence?: Confidence;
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

/** The scenarios of a case, or null when it has none. */
function scenariosFrom(row: InvestmentCase): ScenariosRecord | null {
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
  return {
    downside: { price: downsidePrice, by: downsideBy },
    base: { price: basePrice, by: baseBy },
    upside: { price: upsidePrice, by: upsideBy },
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
    ...(row.bet === null ? {} : { whyWrong: row.bet }),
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

/** A case version as the agents read it, in the shape of its decision. */
export function caseRecord(row: InvestmentCase): CaseRecord {
  const scenarios = scenariosFrom(row);
  if (row.decision === "own") {
    return {
      ...baseOf(row),
      decision: "own",
      marketBelieves: required(row, row.marketBelieves, "marketBelieves"),
      ...(row.edgeKind === null
        ? { bet: required(row, row.bet, "bet") }
        : {
            whyWrong: required(row, row.bet, "whyWrong"),
            edgeKind: row.edgeKind,
          }),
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

/** A tracked case as the agents read it: no weight or quantity of the fund. */
export function trackedRecord(entry: TrackedCase): TrackedCaseRecord {
  return {
    ...caseRecord(entry.row),
    latestClose: entry.latest,
    returnSinceWrittenPct: entry.returnSinceWrittenPct,
    sp500ReturnSinceWrittenPct: entry.sp500ReturnSinceWrittenPct,
  };
}
