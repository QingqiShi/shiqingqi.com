import { and, eq, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { ServerError, requireText } from "../server-error.ts";
import { investmentViews, type InvestmentView } from "./decisions-schema.ts";
import type { ScoreInput } from "./score-case.ts";

/** Sets the outcome of one view version, once its check date has come. A version is scored once. */
export async function scoreView(
  db: FundDb,
  { scorer, id, outcome, note, today, now }: ScoreInput,
): Promise<InvestmentView> {
  requireRole(scorer, "pm", "score a view");
  const text = requireText(note, "note on the outcome");
  const row = (
    await db.select().from(investmentViews).where(eq(investmentViews.id, id))
  ).at(0);
  if (row === undefined) {
    throw new ServerError(
      404,
      "unknown_view",
      `There is no view version with the id ${id}. get_views gives the id of each version.`,
    );
  }
  if (today < row.checkOn) {
    throw new ServerError(
      409,
      "not_due",
      `This version of the view ${row.name} can be scored from its check date, ${row.checkOn}. Today is ${today}.`,
    );
  }
  const scored = (
    await db
      .update(investmentViews)
      .set({ outcome, outcomeNote: text, outcomeAt: now })
      .where(and(eq(investmentViews.id, id), isNull(investmentViews.outcome)))
      .returning()
  ).at(0);
  if (scored === undefined) {
    throw new ServerError(
      409,
      "already_scored",
      `This version of the view ${row.name} already has an outcome, and an outcome is set once.`,
    );
  }
  return scored;
}
