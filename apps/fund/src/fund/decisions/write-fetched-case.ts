import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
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
import {
  investmentCases,
  type InvestmentCase,
  type WrongIf,
} from "./decisions-schema.ts";
import { currentViewsOf } from "./load-current-views.ts";
import { requireAfter } from "./require-after.ts";
import { riskKey } from "./risk-key.ts";

type Decision = InvestmentCase["decision"];
type ScenarioName = "downside" | "base" | "upside";

const SCENARIOS: readonly ScenarioName[] = ["downside", "base", "upside"];

interface Scenario {
  price: number;
  by: string;
}

export interface CaseInput {
  symbol: string;
  decision: Decision;
  marketBelieves: string;
  whyWrong?: string;
  edgeKind?: NonNullable<InvestmentCase["edgeKind"]>;
  views?: string[];
  proof: string;
  proofBy: string;
  wrongIf: { condition: string; checkBy?: string | null }[];
  scenarios: Record<ScenarioName, Scenario>;
  confidence: number;
  mainRisk: string;
  bearCase?: string;
  bearAnswer?: string;
  passReason?: string;
}

/** The checks of a case that need no data. Returns the case as it is stored, without its price. */
function readCase(input: CaseInput, today: string) {
  const symbol = requireText(input.symbol, "symbol").toUpperCase();
  const wrongIf: WrongIf[] = input.wrongIf.map((item, index) => ({
    condition: requireText(
      item.condition,
      `condition of wrongIf item ${String(index + 1)}`,
    ),
    checkBy:
      item.checkBy == null
        ? null
        : requireDay(
            item.checkBy,
            `checkBy date of wrongIf item ${String(index + 1)}`,
          ),
  }));
  if (wrongIf.length < 1 || wrongIf.length > 3) {
    throw new ServerError(
      400,
      "wrong_if_count",
      "Give one to three conditions that would show the case is wrong.",
    );
  }
  for (const name of SCENARIOS) {
    const scenario = input.scenarios[name];
    if (!Number.isFinite(scenario.price) || scenario.price <= 0) {
      throw new ServerError(
        400,
        "invalid_price",
        `The ${name} price must be a positive number of USD per share.`,
      );
    }
    requireAfter(scenario.by, today, `date of the ${name} scenario`);
  }
  const { downside, base, upside } = input.scenarios;
  if (downside.price > base.price || base.price > upside.price) {
    throw new ServerError(
      400,
      "scenario_order",
      `The prices must rise from downside to base to upside: they are ${String(downside.price)}, ${String(base.price)} and ${String(upside.price)}.`,
    );
  }
  if (
    !Number.isFinite(input.confidence) ||
    input.confidence < 0 ||
    input.confidence > 1
  ) {
    throw new ServerError(
      400,
      "invalid_confidence",
      "confidence is the probability that the base scenario or better happens: a number from 0 to 1.",
    );
  }
  const mainRisk = riskKey(input.mainRisk);
  if (mainRisk === "") {
    throw new ServerError(400, "empty_text", "Give a main risk: it is empty.");
  }
  const views = [...new Set((input.views ?? []).map(riskKey))];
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
  const whyWrong = optionalText(input.whyWrong);
  const edgeKind = input.edgeKind ?? null;
  if (input.decision !== "pass" && (whyWrong === null || edgeKind === null)) {
    throw new ServerError(
      400,
      "no_edge",
      `A case whose decision is ${input.decision} says why the market is wrong: give whyWrong and edgeKind.`,
    );
  }
  if ((whyWrong === null) !== (edgeKind === null)) {
    throw new ServerError(
      400,
      "edge_half_given",
      "Give whyWrong and edgeKind together, or for a pass where you do not think the market is wrong, neither.",
    );
  }
  if (edgeKind === "view" && views.length === 0) {
    throw new ServerError(
      400,
      "view_edge_without_view",
      "A case whose edgeKind is view names the view that the market prices wrong in views.",
    );
  }
  const passReason = optionalText(input.passReason);
  if (input.decision === "pass" && passReason === null) {
    throw new ServerError(
      400,
      "no_pass_reason",
      "A case whose decision is pass needs a passReason: why the fund does not own the stock.",
    );
  }
  if (input.decision !== "pass" && passReason !== null) {
    throw new ServerError(
      400,
      "pass_reason_without_pass",
      `Only a case whose decision is pass has a passReason. This case's decision is ${input.decision}.`,
    );
  }
  return {
    symbol,
    decision: input.decision,
    marketBelieves: requireText(input.marketBelieves, "marketBelieves"),
    whyWrong,
    edgeKind,
    views,
    proof: requireText(input.proof, "proof"),
    proofBy: requireAfter(input.proofBy, today, "proofBy date"),
    wrongIf,
    downsidePrice: downside.price,
    downsideBy: downside.by,
    basePrice: base.price,
    baseBy: base.by,
    upsidePrice: upside.price,
    upsideBy: upside.by,
    confidence: input.confidence,
    mainRisk,
    bearCase: optionalText(input.bearCase),
    bearAnswer: optionalText(input.bearAnswer),
    passReason,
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
 * The part of `write_case` that fetches data, outside a transaction. It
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
  requireRole(writer, "pm", "write a case");
  const { symbol } = readCase(input, today);
  return latestClose(db, { symbol, provider, now });
}

/** Stores a new version of a stock's case, at the price that `fetchCasePrice` read. */
export async function writeFetchedCase(
  db: FundDb,
  { writer, teamSessionId, input, today, now }: WriteCaseInput,
  price: LatestClose,
): Promise<InvestmentCase> {
  requireRole(writer, "pm", "write a case");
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
        .select({ version: max(investmentCases.version) })
        .from(investmentCases)
        .where(eq(investmentCases.symbol, record.symbol))
    ).at(0)?.version;
    const [row] = await tx
      .insert(investmentCases)
      .values({
        ...record,
        version: (last ?? 0) + 1,
        writtenAt: now,
        teamSessionId,
        writtenBy: writer.id,
        priceAtWriting: price.close,
        priceDate: price.date,
      })
      .returning();
    return row;
  });
}
