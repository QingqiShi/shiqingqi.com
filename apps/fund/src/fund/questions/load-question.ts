import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { researchQuestions } from "../decisions/decisions-schema.ts";
import { ServerError } from "../server-error.ts";
import { questionRecord, type QuestionRecord } from "./question-record.ts";

export async function loadQuestion(
  db: FundDb,
  id: string,
): Promise<QuestionRecord> {
  const row = (
    await db
      .select()
      .from(researchQuestions)
      .where(eq(researchQuestions.id, id))
  ).at(0);
  if (row === undefined) throw noSuchQuestion();
  return questionRecord(row);
}

export function noSuchQuestion(): ServerError {
  return new ServerError(
    404,
    "no_such_question",
    "There is no question with this id. get_judgements lists the questions.",
  );
}
