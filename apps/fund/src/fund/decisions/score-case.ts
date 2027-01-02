import { and, eq, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { ServerError, requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { investmentCases, type InvestmentCase } from "./decisions-schema.ts";

export interface ScoreInput {
  scorer: Pick<Agent, "id" | "role">;
  id: string;
  outcome: "right" | "wrong";
  note: string;
  today: string;
  now: Date;
}

/**
 * Sets the outcome of one version of a case to own, once its proof date
 * has come. Only a case to own has a proof, so a watch or pass version is
 * denied. A version is scored once: a second score is denied.
 */
export async function scoreCase(
  db: FundDb,
  { scorer, id, outcome, note, today, now }: ScoreInput,
): Promise<InvestmentCase> {
  requirePm(scorer, "score a case");
  const text = requireText(note, "note on the outcome");
  const row = (
    await db.select().from(investmentCases).where(eq(investmentCases.id, id))
  ).at(0);
  if (row === undefined) {
    throw new ServerError(
      404,
      "unknown_case",
      `There is no case version with the id ${id}. get_judgements gives the id of each version.`,
    );
  }
  if (row.decision !== "own" || row.proofBy === null) {
    throw new ServerError(
      409,
      "not_own_case",
      `Version ${String(row.version)} of the ${row.symbol} case is a ${row.decision} case. Only a case to own has a proof, so only its versions are scored.`,
    );
  }
  if (today < row.proofBy) {
    throw new ServerError(
      409,
      "not_due",
      `This version of the ${row.symbol} case can be scored from its proof date, ${row.proofBy}. Today is ${today}.`,
    );
  }
  const scored = (
    await db
      .update(investmentCases)
      .set({ outcome, outcomeNote: text, outcomeAt: now })
      .where(and(eq(investmentCases.id, id), isNull(investmentCases.outcome)))
      .returning()
  ).at(0);
  if (scored === undefined) {
    throw new ServerError(
      409,
      "already_scored",
      `This version of the ${row.symbol} case already has an outcome, and an outcome is set once.`,
    );
  }
  return scored;
}
