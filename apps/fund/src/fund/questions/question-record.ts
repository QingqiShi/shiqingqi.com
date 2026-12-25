import type { ResearchQuestion } from "../decisions/decisions-schema.ts";

/** A question as the agents and the pages read it. */
export function questionRecord(row: ResearchQuestion) {
  return {
    id: row.id,
    symbol: row.symbol,
    view: row.view,
    question: row.question,
    openedAt: row.openedAt.toISOString(),
    findings: row.findings,
    findingsAt: row.findingsAt?.toISOString() ?? null,
    closed:
      row.result === null || row.answer === null || row.closedAt === null
        ? null
        : {
            result: row.result,
            answer: row.answer,
            at: row.closedAt.toISOString(),
          },
  };
}

export type QuestionRecord = ReturnType<typeof questionRecord>;
