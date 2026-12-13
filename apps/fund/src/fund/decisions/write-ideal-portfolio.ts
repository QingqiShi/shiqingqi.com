import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { Agent } from "../types.ts";
import {
  idealPortfolios,
  type IdealItem,
  type IdealPortfolio,
} from "./decisions-schema.ts";
import { currentCasesOf } from "./load-current-cases.ts";

/** How much a sum of weights may pass 1 by rounding alone. */
const ROUNDING = 1e-9;

interface WriteIdealInput {
  writer: Pick<Agent, "id" | "role">;
  teamSessionId: string;
  items: { symbol: string; weight: number }[];
  marketView: string;
  now: Date;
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
    cashWeight: Math.max(0, Math.round((1 - invested) * 10_000) / 10_000),
    marketView: row.marketView,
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
  const marketView = requireText(input.marketView, "marketView");
  return runTransaction(db, (tx) =>
    storeIdealPortfolio(tx, { ...input, items, marketView }),
  );
}

async function storeIdealPortfolio(
  db: FundDb,
  input: WriteIdealInput & { items: IdealItem[]; marketView: string },
): Promise<IdealPortfolio> {
  const { items, marketView } = input;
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
  const [row] = await db
    .insert(idealPortfolios)
    .values({
      teamSessionId: input.teamSessionId,
      writtenAt: input.now,
      writtenBy: input.writer.id,
      items,
      marketView,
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
