import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { canReword } from "../decisions/can-reword.ts";
import {
  researchQuestions,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { ServerError, requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { lockQuestion } from "./lock-question.ts";

/** Closes a question with its result. The session that closed it can still replace the result and the answer (`canReword`). */
export async function closeQuestion(
  db: FundDb,
  {
    writer,
    teamSessionId,
    id,
    result,
    answer,
    today,
    now,
  }: {
    writer: Pick<Agent, "id" | "role">;
    teamSessionId: string | null;
    id: string;
    result: NonNullable<ResearchQuestion["result"]>;
    answer: string;
    today: string;
    now: Date;
  },
): Promise<ResearchQuestion> {
  requirePm(writer, "close a question");
  const text = requireText(answer, "answer");
  const row = await lockQuestion(db, id);
  if (
    row.closedAt !== null &&
    !(await canReword(
      db,
      { teamSessionId: row.closedIn, writtenAt: row.closedAt },
      { teamSessionId, today },
    ))
  ) {
    throw new ServerError(
      409,
      "question_closed",
      "This question was closed before, so its result stays as it is. Open a new question with write_question.",
    );
  }
  const [closed] = await db
    .update(researchQuestions)
    .set({
      result,
      answer: text,
      closedAt: row.closedAt ?? now,
      closedIn: row.closedIn ?? teamSessionId,
    })
    .where(eq(researchQuestions.id, id))
    .returning();
  return closed;
}
