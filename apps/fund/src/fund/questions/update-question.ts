import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { canReword } from "../decisions/can-reword.ts";
import {
  researchQuestions,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { ServerError, optionalText, requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { lockQuestion } from "./lock-question.ts";

/** Replaces the findings of an open question and, while the session that opened it can still do so, its words. */
export async function updateQuestion(
  db: FundDb,
  {
    writer,
    teamSessionId,
    id,
    findings,
    question,
    today,
    now,
  }: {
    writer: Pick<Agent, "id" | "role">;
    teamSessionId: string | null;
    id: string;
    findings: string;
    question?: string;
    today: string;
    now: Date;
  },
): Promise<ResearchQuestion> {
  requirePm(writer, "update a question");
  const text = requireText(findings, "findings");
  const row = await lockQuestion(db, id);
  if (row.closedAt !== null) {
    throw new ServerError(
      409,
      "question_closed",
      "This question is closed, so its findings stay as they are. Open a new question with open_question.",
    );
  }
  const words = optionalText(question) ?? row.question;
  if (
    words !== row.question &&
    !(await canReword(
      db,
      { teamSessionId: row.openedIn, writtenAt: row.openedAt },
      { teamSessionId, today },
    ))
  ) {
    throw new ServerError(
      409,
      "question_kept",
      "Only the session that opened a question can change its words, on the same day. Close this question and open another.",
    );
  }
  const [updated] = await db
    .update(researchQuestions)
    .set({
      question: words,
      findings: text,
      findingsAt: now,
      findingsIn: teamSessionId,
    })
    .where(eq(researchQuestions.id, id))
    .returning();
  return updated;
}
