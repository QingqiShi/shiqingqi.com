import { and, asc, desc, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  researchQuestions,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { riskKey } from "../decisions/risk-key.ts";

/** The stock or the view that a question is about. */
export type QuestionSubject = { symbol: string } | { view: string };

export function isAbout(subject: QuestionSubject): SQL {
  return "symbol" in subject
    ? eq(researchQuestions.symbol, subject.symbol)
    : eq(researchQuestions.view, riskKey(subject.view));
}

/** The open questions, the oldest first; only those about `subject` when it is given. */
export async function loadOpenQuestions(
  db: FundDb,
  subject?: QuestionSubject,
): Promise<ResearchQuestion[]> {
  return db
    .select()
    .from(researchQuestions)
    .where(
      and(
        isNull(researchQuestions.closedAt),
        subject === undefined ? undefined : isAbout(subject),
      ),
    )
    .orderBy(asc(researchQuestions.openedAt), asc(researchQuestions.id));
}

/** The closed questions, the newest first; only those about `subject` when it is given. */
export async function loadClosedQuestions(
  db: FundDb,
  subject?: QuestionSubject,
): Promise<ResearchQuestion[]> {
  return db
    .select()
    .from(researchQuestions)
    .where(
      and(
        isNotNull(researchQuestions.closedAt),
        subject === undefined ? undefined : isAbout(subject),
      ),
    )
    .orderBy(desc(researchQuestions.closedAt), desc(researchQuestions.id));
}
