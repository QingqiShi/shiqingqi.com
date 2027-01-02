import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import {
  researchQuestions,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { ServerError, requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { lockQuestion } from "./lock-question.ts";

/** Replaces the findings of an open question. */
export async function updateQuestion(
  db: FundDb,
  {
    writer,
    teamSessionId,
    id,
    findings,
    now,
  }: {
    writer: Pick<Agent, "id" | "role">;
    teamSessionId: string | null;
    id: string;
    findings: string;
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
      "This question is closed, so its findings stay as they are. Open a new question with write_question.",
    );
  }
  const [updated] = await db
    .update(researchQuestions)
    .set({ findings: text, findingsAt: now, findingsIn: teamSessionId })
    .where(eq(researchQuestions.id, id))
    .returning();
  return updated;
}
