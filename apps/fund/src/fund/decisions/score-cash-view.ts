import { and, eq, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { ServerError, requireText } from "../server-error.ts";
import { cashViews, type CashView } from "./decisions-schema.ts";
import type { ScoreInput } from "./score-case.ts";

/** Sets the outcome of a cash view, once its check date has come. A view is scored once. */
export async function scoreCashView(
  db: FundDb,
  { scorer, id, outcome, note, today, now }: ScoreInput,
): Promise<CashView> {
  requireRole(scorer, "pm", "score a cash view");
  const text = requireText(note, "note on the outcome");
  const row = (
    await db.select().from(cashViews).where(eq(cashViews.id, id))
  ).at(0);
  if (row === undefined) {
    throw new ServerError(
      404,
      "unknown_cash_view",
      `There is no cash view with the id ${id}. get_cash_views gives the id of each view.`,
    );
  }
  if (today < row.checkOn) {
    throw new ServerError(
      409,
      "not_due",
      `This cash view can be scored from its check date, ${row.checkOn}. Today is ${today}.`,
    );
  }
  const scored = (
    await db
      .update(cashViews)
      .set({ outcome, outcomeNote: text, outcomeAt: now })
      .where(and(eq(cashViews.id, id), isNull(cashViews.outcome)))
      .returning()
  ).at(0);
  if (scored === undefined) {
    throw new ServerError(
      409,
      "already_scored",
      "This cash view already has an outcome, and an outcome is set once.",
    );
  }
  return scored;
}
