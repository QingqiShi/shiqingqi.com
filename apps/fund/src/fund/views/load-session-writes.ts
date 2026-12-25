import { asc, desc, eq, or } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import {
  cashViews,
  investmentCases,
  investmentViews,
  researchQuestions,
  screenCriteria,
  type InvestmentCase,
  type InvestmentView,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { instruments } from "../fund-schema.ts";

/** What a team session wrote, each view and case at the last version that the session wrote of it. */
export interface SessionWrites {
  views: Pick<InvestmentView, "name" | "title" | "version" | "status">[];
  cases: (Pick<InvestmentCase, "symbol" | "version" | "decision"> & {
    name: string;
  })[];
  /** The questions that the session opened, wrote findings for or closed. */
  questions: (Pick<ResearchQuestion, "id" | "question"> & {
    /** How the session closed it, or else what the session did with it last. */
    step: NonNullable<ResearchQuestion["result"]> | "opened" | "worked_on";
  })[];
  cashViews: {
    id: string;
    checkOn: string;
    /** True when it is the newest cash view, which the page on cash shows. */
    newest: boolean;
  }[];
  /** The versions of the screen's conditions that the session wrote. */
  screenCriteria: {
    id: string;
    /** True when it is the current version. */
    newest: boolean;
  }[];
}

/** Whether the team session wrote anything. */
export function hasWrites(writes: SessionWrites): boolean {
  return [
    writes.views,
    writes.cases,
    writes.questions,
    writes.cashViews,
    writes.screenCriteria,
  ].some((rows) => rows.length > 0);
}

export async function loadSessionWrites(
  db: FundDb,
  teamSessionId: string,
): Promise<SessionWrites> {
  const [views, cases, questions, cash, newestCash, criteria, newestCriteria] =
    await Promise.all([
      db
        .selectDistinctOn([investmentViews.name], {
          name: investmentViews.name,
          title: investmentViews.title,
          version: investmentViews.version,
          status: investmentViews.status,
        })
        .from(investmentViews)
        .where(eq(investmentViews.teamSessionId, teamSessionId))
        .orderBy(asc(investmentViews.name), desc(investmentViews.version)),
      db
        .selectDistinctOn([investmentCases.symbol], {
          symbol: investmentCases.symbol,
          version: investmentCases.version,
          decision: investmentCases.decision,
          name: instruments.name,
        })
        .from(investmentCases)
        .innerJoin(instruments, eq(instruments.symbol, investmentCases.symbol))
        .where(eq(investmentCases.teamSessionId, teamSessionId))
        .orderBy(asc(investmentCases.symbol), desc(investmentCases.version)),
      db
        .select({
          id: researchQuestions.id,
          question: researchQuestions.question,
          result: researchQuestions.result,
          openedIn: researchQuestions.openedIn,
          closedIn: researchQuestions.closedIn,
        })
        .from(researchQuestions)
        .where(
          or(
            eq(researchQuestions.openedIn, teamSessionId),
            eq(researchQuestions.findingsIn, teamSessionId),
            eq(researchQuestions.closedIn, teamSessionId),
          ),
        )
        .orderBy(asc(researchQuestions.openedAt), asc(researchQuestions.id)),
      db
        .select({ id: cashViews.id, checkOn: cashViews.checkOn })
        .from(cashViews)
        .where(eq(cashViews.teamSessionId, teamSessionId))
        .orderBy(asc(cashViews.writtenAt)),
      db
        .select({ id: cashViews.id })
        .from(cashViews)
        .orderBy(desc(cashViews.writtenAt), desc(cashViews.id))
        .limit(1),
      db
        .select({ id: screenCriteria.id })
        .from(screenCriteria)
        .where(eq(screenCriteria.teamSessionId, teamSessionId))
        .orderBy(asc(screenCriteria.writtenAt)),
      db
        .select({ id: screenCriteria.id })
        .from(screenCriteria)
        .orderBy(desc(screenCriteria.writtenAt), desc(screenCriteria.id))
        .limit(1),
    ]);
  const newestId = newestCash.at(0)?.id;
  const newestCriteriaId = newestCriteria.at(0)?.id;
  return {
    views,
    cases,
    questions: questions.map(
      ({ id, question, result, openedIn, closedIn }) => ({
        id,
        question,
        step:
          result !== null && closedIn === teamSessionId
            ? result
            : openedIn === teamSessionId
              ? "opened"
              : "worked_on",
      }),
    ),
    cashViews: cash.map((row) => ({ ...row, newest: row.id === newestId })),
    screenCriteria: criteria.map((row) => ({
      ...row,
      newest: row.id === newestCriteriaId,
    })),
  };
}
