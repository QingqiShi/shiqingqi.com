import { isDeepStrictEqual } from "node:util";
import { runTransaction } from "@tuja/server-db/run-transaction";
import { desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { instruments } from "../fund-schema.ts";
import { latestClose, type LatestClose } from "../market/latest-close.ts";
import type { MarketProvider } from "../market/types.ts";
import {
  ServerError,
  optionalText,
  requireDay,
  requireText,
} from "../server-error.ts";
import type { Agent } from "../types.ts";
import { canReword, type Written } from "./can-reword.ts";
import {
  investmentCases,
  type InvestmentCase,
  type CaseCondition,
} from "./decisions-schema.ts";
import { currentViewsOf } from "./load-current-views.ts";
import { readConclusion } from "./read-conclusion.ts";
import { requireAfter } from "./require-after.ts";
import { riskKey } from "./risk-key.ts";

type ScenarioName = "downside" | "base" | "upside";

const SCENARIOS: readonly ScenarioName[] = ["downside", "base", "upside"];

interface Scenario {
  price: number;
  by: string;
}

interface ConditionInput {
  condition: string;
  checkBy?: string | null;
}

/** A case to own: why the fund owns the stock, or should buy it, and how sure the portfolio manager is. */
export interface OwnCaseInput {
  symbol: string;
  conclusion: string;
  marketBelieves: string;
  whyWrong: string;
  edgeKind: NonNullable<InvestmentCase["edgeKind"]>;
  views?: string[];
  proof: string;
  proofBy: string;
  wrongIf: ConditionInput[];
  scenarios: Record<ScenarioName, Scenario>;
  confidence: number;
  mainRisk: string;
  bearCase?: string;
  bearAnswer?: string;
}

/** A watch case: why a stock the fund does not own could earn a place in it, and what would make the portfolio manager buy it or drop it. */
export interface WatchCaseInput {
  symbol: string;
  conclusion: string;
  whyWatch: string;
  waitingFor: ConditionInput[];
  views?: string[];
  scenarios?: Record<ScenarioName, Scenario>;
  confidence?: number;
}

/** A pass case: why the fund does not own a stock, and what would end that reason. */
export interface PassCaseInput {
  symbol: string;
  conclusion: string;
  passReason: string;
  lookAgainIf: string[];
}

/** A case of any kind, with its kind as its decision. */
export type CaseInput =
  | ({ decision: "own" } & OwnCaseInput)
  | ({ decision: "watch" } & WatchCaseInput)
  | ({ decision: "pass" } & PassCaseInput);

function countOf(
  items: readonly unknown[],
  code: string,
  message: string,
): void {
  if (items.length < 1 || items.length > 3) {
    throw new ServerError(400, code, message);
  }
}

function readConditions(
  items: readonly ConditionInput[],
  label: string,
  checkBy: (date: string, name: string) => string,
) {
  return items.map((item, index) => {
    const at = `${label} item ${String(index + 1)}`;
    return {
      condition: requireText(item.condition, `condition of ${at}`),
      checkBy:
        item.checkBy == null
          ? null
          : checkBy(item.checkBy, `checkBy date of ${at}`),
    };
  });
}

function readViews(names: readonly string[] | undefined): string[] {
  const views = [...new Set((names ?? []).map(riskKey))];
  if (views.includes("")) {
    throw new ServerError(
      400,
      "empty_text",
      "Give the name of each view in views: one is empty.",
    );
  }
  if (views.length > 3) {
    throw new ServerError(
      400,
      "views_count",
      "A case rests on at most three views.",
    );
  }
  return views;
}

function readScenarios(
  scenarios: Record<ScenarioName, Scenario>,
  confidence: number,
  today: string,
) {
  for (const name of SCENARIOS) {
    const scenario = scenarios[name];
    if (!Number.isFinite(scenario.price) || scenario.price <= 0) {
      throw new ServerError(
        400,
        "invalid_price",
        `The ${name} price must be a positive number of USD per share.`,
      );
    }
    requireAfter(scenario.by, today, `date of the ${name} scenario`);
  }
  const { downside, base, upside } = scenarios;
  if (downside.price > base.price || base.price > upside.price) {
    throw new ServerError(
      400,
      "scenario_order",
      `The prices must rise from downside to base to upside: they are ${String(downside.price)}, ${String(base.price)} and ${String(upside.price)}.`,
    );
  }
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new ServerError(
      400,
      "invalid_confidence",
      "confidence is the probability that the judgement is right and the stock reaches the upside price by its date: a number from 0 to 1.",
    );
  }
  return {
    downsidePrice: downside.price,
    downsideBy: downside.by,
    basePrice: base.price,
    baseBy: base.by,
    upsidePrice: upside.price,
    upsideBy: upside.by,
    confidence,
  };
}

function readOwnCase(input: OwnCaseInput, today: string) {
  const wrongIf: CaseCondition[] = readConditions(
    input.wrongIf,
    "wrongIf",
    requireDay,
  );
  countOf(
    wrongIf,
    "wrong_if_count",
    "Give one to three conditions that would show the case is wrong.",
  );
  const scenarios = readScenarios(input.scenarios, input.confidence, today);
  const mainRisk = riskKey(input.mainRisk);
  if (mainRisk === "") {
    throw new ServerError(400, "empty_text", "Give a main risk: it is empty.");
  }
  const views = readViews(input.views);
  if (input.edgeKind === "view" && views.length === 0) {
    throw new ServerError(
      400,
      "view_edge_without_view",
      "A case whose edgeKind is view names the view that the market prices wrong in views.",
    );
  }
  return {
    marketBelieves: requireText(input.marketBelieves, "marketBelieves"),
    whyWrong: requireText(input.whyWrong, "whyWrong"),
    edgeKind: input.edgeKind,
    views,
    proof: requireText(input.proof, "proof"),
    proofBy: requireAfter(input.proofBy, today, "proofBy date"),
    wrongIf,
    ...scenarios,
    mainRisk,
    bearCase: optionalText(input.bearCase),
    bearAnswer: optionalText(input.bearAnswer),
  };
}

function readWatchCase(input: WatchCaseInput, today: string) {
  const waitingFor: CaseCondition[] = readConditions(
    input.waitingFor,
    "waitingFor",
    (date, name) => requireAfter(date, today, name),
  );
  countOf(
    waitingFor,
    "waiting_for_count",
    "Give one to three things that would make you buy the stock or drop it from watch.",
  );
  if ((input.scenarios === undefined) !== (input.confidence === undefined)) {
    throw new ServerError(
      400,
      "scenarios_half_given",
      "Give scenarios and confidence together, or neither.",
    );
  }
  return {
    watchReason: requireText(input.whyWatch, "whyWatch"),
    waitingFor,
    views: readViews(input.views),
    ...(input.scenarios === undefined || input.confidence === undefined
      ? {}
      : readScenarios(input.scenarios, input.confidence, today)),
  };
}

function readPassCase(input: PassCaseInput) {
  const lookAgainIf = input.lookAgainIf.map((item, index) =>
    requireText(item, `lookAgainIf item ${String(index + 1)}`),
  );
  countOf(
    lookAgainIf,
    "look_again_if_count",
    "Give one to three things that would end the reason to pass.",
  );
  return {
    passReason: requireText(input.passReason, "passReason"),
    lookAgainIf,
  };
}

/** The checks of a case that need no data. Returns the case as it is stored, without its price. */
function readCase(input: CaseInput, today: string) {
  const symbol = requireText(input.symbol, "symbol").toUpperCase();
  const conclusion = readConclusion(input.conclusion);
  const fields =
    input.decision === "own"
      ? readOwnCase(input, today)
      : input.decision === "watch"
        ? readWatchCase(input, today)
        : readPassCase(input);
  return {
    views: [],
    ...fields,
    symbol,
    conclusion,
    decision: input.decision,
  };
}

interface WriteCaseInput {
  writer: Pick<Agent, "id" | "role">;
  teamSessionId: string | null;
  input: CaseInput;
  today: string;
  now: Date;
}

/**
 * The part of `write_own_case`, `write_watch_case` and `write_pass_case` that fetches data, outside a transaction. It
 * denies a case that fails a check that needs no data, then reads the
 * latest close of the stock (`latestClose`, as a proposed buy does).
 */
export function fetchCasePrice(
  db: FundDb,
  {
    writer,
    input,
    today,
    provider,
    now,
  }: Omit<WriteCaseInput, "teamSessionId"> & { provider: MarketProvider },
): Promise<LatestClose> {
  requirePm(writer, "write a case");
  const { symbol } = readCase(input, today);
  return latestClose(db, { symbol, provider, now });
}

/** Everything in a case but its words: what decides whether two versions make the same judgement. */
function judgementOf(row: Partial<InvestmentCase>) {
  const dates = (items: CaseCondition[] | null | undefined) =>
    items?.map(({ checkBy }) => checkBy) ?? null;
  return {
    decision: row.decision,
    views: row.views?.toSorted(),
    edgeKind: row.edgeKind ?? null,
    proofBy: row.proofBy ?? null,
    wrongIf: dates(row.wrongIf),
    waitingFor: dates(row.waitingFor),
    lookAgainIf: row.lookAgainIf?.length ?? null,
    scenarios: [
      row.downsidePrice,
      row.downsideBy,
      row.basePrice,
      row.baseBy,
      row.upsidePrice,
      row.upsideBy,
      row.confidence,
    ].map((value) => value ?? null),
    mainRisk: row.mainRisk ?? null,
    hasBearCase: (row.bearCase ?? null) !== null,
    hasBearAnswer: (row.bearAnswer ?? null) !== null,
  };
}

/**
 * Stores a new version of a stock's case, at the price that
 * `fetchCasePrice` read. When the call changes only the words of a version
 * that can still be reworded (`canReword`), it puts them in that version
 * instead, which keeps its price: a new version would restart the price
 * that the stock is tracked from, and count the judgement twice
 * (`loadPurchaseLimit`).
 */
export async function writeFetchedCase(
  db: FundDb,
  { writer, teamSessionId, input, today, now }: WriteCaseInput,
  price: LatestClose,
): Promise<Written<InvestmentCase>> {
  requirePm(writer, "write a case");
  const record = readCase(input, today);
  return runTransaction(db, async (tx) => {
    const current = await currentViewsOf(tx, record.views);
    const notHeld = record.views.filter((name) => current.get(name) !== "held");
    if (notHeld.length > 0) {
      throw new ServerError(
        409,
        "view_not_held",
        `A case rests only on views that you hold now. ${notHeld
          .map((name) =>
            current.has(name)
              ? `The view ${name} is dropped.`
              : `There is no view named ${name}.`,
          )
          .join(" ")} get_views lists the views; write_view writes one.`,
      );
    }
    if (price.instrument !== null) {
      await tx
        .insert(instruments)
        .values(price.instrument)
        .onConflictDoNothing();
    }
    const last = (
      await tx
        .select()
        .from(investmentCases)
        .where(eq(investmentCases.symbol, record.symbol))
        .orderBy(desc(investmentCases.version))
        .limit(1)
    ).at(0);
    if (
      last !== undefined &&
      isDeepStrictEqual(judgementOf(record), judgementOf(last)) &&
      (await canReword(tx, last, { teamSessionId, today }))
    ) {
      const [row] = await tx
        .update(investmentCases)
        .set(record)
        .where(eq(investmentCases.id, last.id))
        .returning();
      return { row, reworded: true };
    }
    const [row] = await tx
      .insert(investmentCases)
      .values({
        ...record,
        version: (last?.version ?? 0) + 1,
        writtenAt: now,
        teamSessionId,
        writtenBy: writer.id,
        priceAtWriting: price.close,
        priceDate: price.date,
      })
      .returning();
    return { row, reworded: false };
  });
}
