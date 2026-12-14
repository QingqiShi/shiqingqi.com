import { runTransaction } from "@tuja/server-db/run-transaction";
import { desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { Agent } from "../types.ts";
import {
  idealPortfolios,
  type IdealItem,
  type IdealPortfolio,
  type InvestmentCase,
  type InvestmentView,
  type ViewWeights,
} from "./decisions-schema.ts";
import { currentCasesOf } from "./load-current-cases.ts";
import { currentViewsOf } from "./load-current-views.ts";
import { roundWeight } from "./weight-gaps.ts";

/** How much a sum of weights may pass 1 by rounding alone. */
const ROUNDING = 1e-9;

interface WriteIdealInput {
  writer: Pick<Agent, "id" | "role">;
  teamSessionId: string;
  items: { symbol: string; weight: number }[];
  rationale: string;
  now: Date;
}

/**
 * How the weights of `items` rest on the views that their current cases
 * name. A stock whose case names two views counts in both, so the weights
 * by view can add up to more than the invested weight. The views with the
 * most weight come first.
 */
export function weightsByView(
  items: readonly IdealItem[],
  cases: ReadonlyMap<string, Pick<InvestmentCase, "views">>,
  statuses: ReadonlyMap<string, InvestmentView["status"]>,
): ViewWeights {
  const byView = new Map<string, number>();
  let onNoView = 0;
  for (const item of items) {
    const views = cases.get(item.symbol)?.views ?? [];
    if (views.length === 0) onNoView += item.weight;
    for (const view of views) {
      byView.set(view, (byView.get(view) ?? 0) + item.weight);
    }
  }
  return {
    byView: [...byView]
      .map(([view, weight]) => ({
        view,
        weight: roundWeight(weight),
        held: statuses.get(view) === "held",
      }))
      .toSorted((a, b) => b.weight - a.weight || a.view.localeCompare(b.view)),
    onNoView: roundWeight(onNoView),
  };
}

/** The ideal portfolio as the agents read it: its weights and its cash, with no weight of the book. */
export function idealRecord(row: IdealPortfolio) {
  const invested = row.items.reduce((sum, item) => sum + item.weight, 0);
  return {
    id: row.id,
    teamSessionId: row.teamSessionId,
    writtenAt: row.writtenAt.toISOString(),
    writtenBy: row.writtenBy,
    items: row.items,
    cashWeight: Math.max(0, roundWeight(1 - invested)),
    rationale: row.rationale,
    viewWeights: row.viewWeights,
    differences: row.differences,
    weightsWithheldUntilWritten: row.weightsWithheldUntilWritten,
  };
}

function readItems(items: WriteIdealInput["items"]): IdealItem[] {
  const read = items.map((item) => ({
    symbol: requireText(item.symbol, "symbol").toUpperCase(),
    weight: item.weight,
  }));
  const seen = new Set<string>();
  for (const item of read) {
    if (seen.has(item.symbol)) {
      throw new ServerError(
        400,
        "repeated_symbol",
        `${item.symbol} is in the ideal portfolio twice. Give each stock once, with its whole weight.`,
      );
    }
    seen.add(item.symbol);
    if (!Number.isFinite(item.weight) || item.weight <= 0) {
      throw new ServerError(
        400,
        "invalid_weight",
        `The weight of ${item.symbol} must be above 0. Leave out a stock that the ideal portfolio does not hold.`,
      );
    }
  }
  const total = read.reduce((sum, item) => sum + item.weight, 0);
  if (total > 1 + ROUNDING) {
    throw new ServerError(
      400,
      "weights_above_one",
      `The weights add up to ${total.toFixed(4)}. They are fractions of the net asset value, so they add up to at most 1; cash is the rest.`,
    );
  }
  return read;
}

/**
 * Stores the ideal portfolio of an open team session. A team session has at
 * most one. Each stock in it needs a current case whose decision is not
 * pass, so that every position the portfolio manager wants rests on a
 * written case.
 */
export async function writeIdealPortfolio(
  db: FundDb,
  input: WriteIdealInput,
): Promise<IdealPortfolio> {
  requireRole(input.writer, "pm", "write the ideal portfolio");
  const items = readItems(input.items);
  const rationale = requireText(input.rationale, "rationale");
  return runTransaction(db, (tx) =>
    storeIdealPortfolio(tx, { ...input, items, rationale }),
  );
}

async function storeIdealPortfolio(
  db: FundDb,
  input: WriteIdealInput & { items: IdealItem[] },
): Promise<IdealPortfolio> {
  const { items, rationale } = input;
  await lockOpenTeamSession(db, input.teamSessionId);
  const existing = (
    await db
      .select({ id: idealPortfolios.id })
      .from(idealPortfolios)
      .where(eq(idealPortfolios.teamSessionId, input.teamSessionId))
  ).at(0);
  if (existing !== undefined) {
    throw new ServerError(
      409,
      "already_written",
      "This session already has its ideal portfolio, and a session has one. Settle its differences with resolve_differences.",
    );
  }
  const cases = await currentCasesOf(
    db,
    items.map((item) => item.symbol),
  );
  const withoutCase = items.filter(
    (item) => (cases.get(item.symbol)?.decision ?? "pass") === "pass",
  );
  if (withoutCase.length > 0) {
    throw new ServerError(
      409,
      "no_case",
      `Every stock in the ideal portfolio needs a current case whose decision is own or watch. ${withoutCase
        .map((item) =>
          cases.has(item.symbol)
            ? `The current case of ${item.symbol} is a pass.`
            : `${item.symbol} has no case.`,
        )
        .join(" ")} Write the case first with write_case.`,
    );
  }
  const statuses = await currentViewsOf(db, [
    ...new Set([...cases.values()].flatMap((row) => row.views)),
  ]);
  const [row] = await db
    .insert(idealPortfolios)
    .values({
      teamSessionId: input.teamSessionId,
      writtenAt: input.now,
      writtenBy: input.writer.id,
      items,
      rationale,
      viewWeights: weightsByView(items, cases, statuses),
      weightsWithheldUntilWritten: true,
    })
    .returning();
  return row;
}

/** The ideal portfolio of a team session, or null when it has none. */
export async function loadIdealPortfolio(
  db: FundDb,
  teamSessionId: string,
): Promise<IdealPortfolio | null> {
  return (
    (
      await db
        .select()
        .from(idealPortfolios)
        .where(eq(idealPortfolios.teamSessionId, teamSessionId))
    ).at(0) ?? null
  );
}

/** The newest ideal portfolio's weights, by view too, for the investor's pages; null before the first. */
export async function loadLatestIdealPortfolio(
  db: FundDb,
): Promise<Pick<
  IdealPortfolio,
  "teamSessionId" | "writtenAt" | "items" | "viewWeights"
> | null> {
  return (
    (
      await db
        .select({
          teamSessionId: idealPortfolios.teamSessionId,
          writtenAt: idealPortfolios.writtenAt,
          items: idealPortfolios.items,
          viewWeights: idealPortfolios.viewWeights,
        })
        .from(idealPortfolios)
        .orderBy(desc(idealPortfolios.writtenAt))
        .limit(1)
    ).at(0) ?? null
  );
}
