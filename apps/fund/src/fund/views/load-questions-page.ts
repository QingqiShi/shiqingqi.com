import { count, isNull } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import {
  researchQuestions,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { loadViewTitles } from "../decisions/load-current-views.ts";
import {
  isAbout,
  loadClosedQuestions,
  loadOpenQuestions,
  type QuestionSubject,
} from "../questions/load-open-questions.ts";
import {
  questionRecord,
  type QuestionRecord,
} from "../questions/question-record.ts";

/** What a question is about, as a page names it. */
export type SubjectLabel =
  | { kind: "stock"; symbol: string }
  | { kind: "view"; name: string; title: string | null };

export type QuestionRow = Omit<QuestionRecord, "symbol" | "view"> & {
  about: SubjectLabel;
};

export interface QuestionsPage {
  /** The oldest first. */
  open: QuestionRow[];
  /** The newest first. */
  closed: QuestionRow[];
}

/** Every question, or every question about `subject`. */
export async function loadQuestionsPage(
  db: FundDb,
  subject?: QuestionSubject,
): Promise<QuestionsPage> {
  const [open, closed] = await Promise.all([
    loadOpenQuestions(db, subject),
    loadClosedQuestions(db, subject),
  ]);
  const titles = await loadViewTitles(
    db,
    [...open, ...closed].flatMap(({ view }) => (view === null ? [] : [view])),
  );
  const labelOf = ({ symbol, view }: ResearchQuestion): SubjectLabel =>
    symbol === null
      ? { kind: "view", name: view ?? "", title: titles[view ?? ""] ?? null }
      : { kind: "stock", symbol };
  const shown = (row: ResearchQuestion): QuestionRow => {
    const { symbol: _symbol, view: _view, ...record } = questionRecord(row);
    return { ...record, about: labelOf(row) };
  };
  return { open: open.map(shown), closed: closed.map(shown) };
}

export interface QuestionCounts {
  open: number;
  all: number;
}

/** How many questions there are, all of them or those about `subject`, and how many are open. */
export async function countQuestions(
  db: FundDb,
  subject?: QuestionSubject,
): Promise<QuestionCounts> {
  const about = subject === undefined ? undefined : isAbout(subject);
  const rows = await db
    .select({ isOpen: isNull(researchQuestions.closedAt), n: count() })
    .from(researchQuestions)
    .where(about)
    .groupBy(isNull(researchQuestions.closedAt));
  return {
    open: rows.find(({ isOpen }) => isOpen === true)?.n ?? 0,
    all: rows.reduce((total, { n }) => total + n, 0),
  };
}

/** The texts of the team on the page, for `loadTeamTextSeed`. */
export function questionTexts({ open, closed }: QuestionsPage) {
  return [...open, ...closed].map(({ question, findings, closed, about }) => [
    question,
    findings,
    closed?.answer,
    about.kind === "view" ? about.title : null,
  ]);
}
