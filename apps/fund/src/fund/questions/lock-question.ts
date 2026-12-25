import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  researchQuestions,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { noSuchQuestion } from "./load-question.ts";

/** Reads a question and locks its row until the caller's transaction ends. */
export async function lockQuestion(
  db: FundDb,
  id: string,
): Promise<ResearchQuestion> {
  const row = (
    await db
      .select()
      .from(researchQuestions)
      .where(eq(researchQuestions.id, id))
      .for("update")
  ).at(0);
  if (row === undefined) throw noSuchQuestion();
  return row;
}
