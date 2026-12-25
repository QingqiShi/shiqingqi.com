import type { FundDb } from "#src/db/types.ts";
import {
  loadClosedQuestions,
  loadOpenQuestions,
} from "./load-open-questions.ts";
import { questionRecord } from "./question-record.ts";

/** Every question: the open ones in full, and a line for each closed one, whose number only grows. */
export async function listQuestions(db: FundDb) {
  const [open, closed] = await Promise.all([
    loadOpenQuestions(db),
    loadClosedQuestions(db),
  ]);
  return {
    open: open.map(questionRecord),
    closed: closed.map(({ id, symbol, view, question, result, closedAt }) => ({
      id,
      symbol,
      view,
      question,
      result,
      closedAt: closedAt?.toISOString() ?? null,
    })),
  };
}
