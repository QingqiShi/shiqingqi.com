import { and, asc, desc, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { canReword } from "../decisions/can-reword.ts";
import {
  cashViews,
  investmentCases,
  investmentViews,
  researchQuestions,
  screenCriteria,
  type CauseMap,
  type InvestmentCase,
  type InvestmentView,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { readConclusion } from "../decisions/read-conclusion.ts";
import {
  readLineWords,
  readStepArea,
  readStepFigure,
  readStepLabel,
} from "../decisions/read-reasoning.ts";
import { reasoningOf } from "../decisions/reasoning-of.ts";
import { riskKey } from "../decisions/risk-key.ts";
import { teamSessions } from "../fund-schema.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import { waitingPlannedStarts } from "../team-start/plan-start.ts";
import { plannedStarts } from "../team-start/planned-starts-schema.ts";
import { sessionPagePath } from "../ui/session-page-path.ts";
import type { SitePage } from "../ui/site-page.ts";
import { stockPagePath } from "../ui/stock-page-path.ts";
import { viewPagePath } from "../ui/view-page-path.ts";

/** A text of the portfolio manager whose words can still change. */
export interface EditableText {
  /** What the text is, as the tool that wrote it names it. */
  name: string;
  text: string;
  /** The pages that show it. */
  pages: string[];
  /** Stores new words for the whole text. */
  save: (text: string) => Promise<unknown>;
}

interface Editor {
  teamSessionId: string | null;
  today: string;
  now: Date;
}

/** Makes the editable texts of one row. A field that the row does not have gives none. */
function textsOf<Row>(
  update: (change: Partial<Row>) => Promise<unknown>,
  pageOf: (part?: string) => string,
) {
  return (
    name: string,
    text: string | null,
    part: string | undefined,
    change: (text: string) => Partial<Row>,
    /** Set when the main page of the subject shows the text too. */
    onMainPage = false,
  ): EditableText[] =>
    text === null
      ? []
      : [
          {
            name,
            text,
            pages: onMainPage ? [pageOf(), pageOf(part)] : [pageOf(part)],
            save: (words) => update(change(words)),
          },
        ];
}

async function caseTexts(
  db: FundDb,
  symbol: string,
  editor: Editor,
): Promise<EditableText[]> {
  const row = (
    await db
      .select()
      .from(investmentCases)
      .where(eq(investmentCases.symbol, symbol))
      .orderBy(desc(investmentCases.version))
      .limit(1)
      .for("update")
  ).at(0);
  if (row === undefined || !(await canReword(db, row, editor))) return [];
  const text = textsOf<InvestmentCase>(
    (change) =>
      db
        .update(investmentCases)
        .set(change)
        .where(eq(investmentCases.id, row.id)),
    (part) => stockPagePath(symbol, part),
  );
  const conditions = (name: "wrongIf" | "waitingFor") =>
    (row[name] ?? []).flatMap((item, index, items) =>
      text(
        `condition of ${name} item ${String(index + 1)}`,
        item.condition,
        "signals",
        (condition) => ({ [name]: items.with(index, { ...item, condition }) }),
      ),
    );
  return [
    ...text("conclusion", row.conclusion, undefined, (words) => ({
      conclusion: readConclusion(words),
    })),
    ...text("marketBelieves", row.marketBelieves, "reason", (words) => ({
      marketBelieves: words,
    })),
    ...text(
      row.edgeKind === null ? "bet" : "whyWrong",
      row.bet,
      "reason",
      (words) => ({ bet: words }),
    ),
    ...text("proof", row.proof, "reason", (words) => ({ proof: words })),
    ...text("whyWatch", row.watchReason, "reason", (words) => ({
      watchReason: words,
    })),
    ...text("passReason", row.passReason, "reason", (words) => ({
      passReason: words,
    })),
    ...conditions("wrongIf"),
    ...conditions("waitingFor"),
    ...(row.lookAgainIf ?? []).flatMap((item, index, items) =>
      text(
        `lookAgainIf item ${String(index + 1)}`,
        item,
        "signals",
        (words) => ({ lookAgainIf: items.with(index, words) }),
      ),
    ),
    ...text("bearCase", row.bearCase, "bear", (words) => ({ bearCase: words })),
    ...text("bearAnswer", row.bearAnswer, "bear", (words) => ({
      bearAnswer: words,
    })),
  ];
}

/** The texts of the steps and links of a map. `save` gives the change that stores the map with new words in it. */
function mapTexts<M extends CauseMap>(
  map: M,
  save: (map: M) => Partial<InvestmentView>,
  text: ReturnType<typeof textsOf<InvestmentView>>,
  isOnMainPage: boolean,
): EditableText[] {
  const { steps, links } = map;
  const stepTexts = steps.flatMap((step, index) => {
    const field = (
      name: string,
      value: string | null,
      read: (words: string) => Partial<typeof step>,
      isInCell = false,
    ) =>
      text(
        `${name} of the step ${step.id}`,
        value,
        "chain",
        (words) =>
          save({
            ...map,
            steps: steps.with(index, { ...step, ...read(words) }),
          }),
        isInCell && isOnMainPage,
      );
    return [
      ...field(
        "label",
        step.label,
        (words) => ({ label: readStepLabel(words, step.id) }),
        true,
      ),
      ...field(
        "area",
        step.area,
        (words) => ({ area: readStepArea(words, step.id) }),
        true,
      ),
      ...field(
        "figure",
        step.figure,
        (words) => ({ figure: readStepFigure(words, step.id) }),
        true,
      ),
      ...field("text", step.step, (words) => ({ step: words })),
      ...field("evidence", step.evidence, (words) => ({ evidence: words })),
    ];
  });
  const linkTexts = links.flatMap((link, index) =>
    text(
      `how of the link from ${link.from} to ${link.to}`,
      link.how,
      "chain",
      (how) => save({ ...map, links: links.with(index, { ...link, how }) }),
    ),
  );
  return [...stepTexts, ...linkTexts];
}

/** The texts of a view's reasoning. A version with a former straight chain has none: the session that wrote it has ended. */
function reasoningTexts(
  row: InvestmentView,
  text: ReturnType<typeof textsOf<InvestmentView>>,
): EditableText[] {
  if (row.reasoning === null) return [];
  const reasoning = reasoningOf(row);
  const { lines, ifWrong, weakest } = reasoning;
  const lineTexts = lines.flatMap((line, index) => {
    const of = `line ${String(index + 1)}`;
    return (["name", "title", "story"] as const).flatMap((field) =>
      text(
        `${field} of ${of}`,
        line[field],
        "chain",
        (words) => ({
          reasoning: {
            ...reasoning,
            lines: lines.with(index, {
              ...line,
              [field]: readLineWords[field](words, of),
            }),
          },
        }),
        field === "name",
      ),
    );
  });
  const ifWrongTexts =
    ifWrong === null
      ? []
      : [
          ...(["title", "story"] as const).flatMap((field) =>
            text(`${field} of ifWrong`, ifWrong[field], "chain", (words) => ({
              reasoning: {
                ...reasoning,
                ifWrong: {
                  ...ifWrong,
                  [field]: readLineWords[field](words, "ifWrong"),
                },
              },
            })),
          ),
          ...mapTexts(
            ifWrong,
            (map) => ({ reasoning: { ...reasoning, ifWrong: map } }),
            text,
            false,
          ),
        ];
  return [
    ...lineTexts,
    ...mapTexts(reasoning, (map) => ({ reasoning: map }), text, true),
    ...ifWrongTexts,
    ...text("weakest.why", weakest.why, "chain", (why) => ({
      reasoning: { ...reasoning, weakest: { ...weakest, why } },
    })),
    ...text("weighing", reasoning.weighing, "weighing", (weighing) => ({
      reasoning: { ...reasoning, weighing },
    })),
  ];
}

async function viewTexts(
  db: FundDb,
  name: string,
  editor: Editor,
): Promise<EditableText[]> {
  const row = (
    await db
      .select()
      .from(investmentViews)
      .where(eq(investmentViews.name, name))
      .orderBy(desc(investmentViews.version))
      .limit(1)
      .for("update")
  ).at(0);
  if (row === undefined || !(await canReword(db, row, editor))) return [];
  const text = textsOf<InvestmentView>(
    (change) =>
      db
        .update(investmentViews)
        .set(change)
        .where(eq(investmentViews.id, row.id)),
    (part) =>
      part === undefined ? viewPagePath(name) : `${viewPagePath(name)}/${part}`,
  );
  return [
    ...text("title", row.title, undefined, (title) => ({ title })),
    ...text("dropReason", row.dropReason, undefined, (dropReason) => ({
      dropReason,
    })),
    ...text("claim", row.claim, "claim", (claim) => ({ claim })),
    ...text("marketBelieves", row.marketBelieves, "market", (words) => ({
      marketBelieves: words,
    })),
    ...text("fundDoes", row.fundDoes, "fund", (fundDoes) => ({
      fundDoes,
    })),
    ...reasoningTexts(row, text),
    ...row.signals.flatMap((item, index, signals) =>
      text(`signal ${String(index + 1)}`, item.signal, "signals", (signal) => ({
        signals: signals.with(index, { ...item, signal }),
      })),
    ),
    ...text("counterCase", row.counterCase, "counter", (counterCase) => ({
      counterCase,
    })),
    ...text("counterAnswer", row.counterAnswer, "counter", (words) => ({
      counterAnswer: words,
    })),
  ];
}

/** The page that shows the questions about the subject of `row`. */
function questionsPage({ symbol, view }: ResearchQuestion): string {
  return symbol === null
    ? `${viewPagePath(view ?? "")}/questions`
    : stockPagePath(symbol, "questions");
}

/** The words of a question can change while the session that opened it can change them, its answer while the session that closed it can, and its findings also for as long as it is open, because an update replaces them. */
async function questionTexts(
  db: FundDb,
  about: SQL | undefined,
  editor: Editor,
): Promise<EditableText[]> {
  const rows = await db
    .select()
    .from(researchQuestions)
    .where(
      and(
        about,
        or(
          isNull(researchQuestions.closedAt),
          editor.teamSessionId === null
            ? undefined
            : eq(researchQuestions.closedIn, editor.teamSessionId),
        ),
      ),
    )
    .orderBy(asc(researchQuestions.openedAt), asc(researchQuestions.id))
    .for("update");
  const written = (teamSessionId: string | null, writtenAt: Date | null) =>
    writtenAt !== null && canReword(db, { teamSessionId, writtenAt }, editor);
  const texts: EditableText[] = [];
  for (const row of rows) {
    const text = textsOf<ResearchQuestion>(
      (change) =>
        db
          .update(researchQuestions)
          .set(change)
          .where(eq(researchQuestions.id, row.id)),
      () => questionsPage(row),
    );
    const of = (name: string) => `${name} of question ${row.id}`;
    if (await written(row.openedIn, row.openedAt)) {
      texts.push(
        ...text(of("question"), row.question, undefined, (question) => ({
          question,
        })),
      );
    }
    if (
      row.closedAt === null ||
      (await written(row.findingsIn, row.findingsAt))
    ) {
      texts.push(
        ...text(of("findings"), row.findings, undefined, (findings) => ({
          findings,
          findingsAt: editor.now,
          findingsIn: editor.teamSessionId,
        })),
      );
    }
    if (await written(row.closedIn, row.closedAt)) {
      texts.push(
        ...text(of("answer"), row.answer, undefined, (answer) => ({ answer })),
      );
    }
  }
  return texts;
}

async function cashViewTexts(
  db: FundDb,
  page: string,
  editor: Editor,
): Promise<EditableText[]> {
  const row = (
    await db
      .select()
      .from(cashViews)
      .orderBy(desc(cashViews.writtenAt), desc(cashViews.id))
      .limit(1)
      .for("update")
  ).at(0);
  if (row === undefined || !(await canReword(db, row, editor))) return [];
  return [
    {
      name: "view",
      text: row.view,
      pages: [page],
      save: (view) =>
        db.update(cashViews).set({ view }).where(eq(cashViews.id, row.id)),
    },
  ];
}

async function screenTexts(
  db: FundDb,
  page: string,
  editor: Editor,
): Promise<EditableText[]> {
  const row = (
    await db
      .select()
      .from(screenCriteria)
      .orderBy(desc(screenCriteria.writtenAt), desc(screenCriteria.id))
      .limit(1)
      .for("update")
  ).at(0);
  if (row === undefined || !(await canReword(db, row, editor))) return [];
  return [
    {
      name: "reason",
      text: row.reason,
      pages: [page],
      save: (reason) =>
        db
          .update(screenCriteria)
          .set({ reason })
          .where(eq(screenCriteria.id, row.id)),
    },
  ];
}

async function summaryTexts(
  db: FundDb,
  { teamSessionId }: Editor,
): Promise<EditableText[]> {
  if (teamSessionId === null) return [];
  const { minutes } = await lockOpenTeamSession(db, teamSessionId);
  return minutes === null
    ? []
    : [
        {
          name: "summary",
          text: minutes,
          pages: [sessionPagePath(teamSessionId), "/"],
          save: (words) =>
            db
              .update(teamSessions)
              .set({ minutes: words })
              .where(eq(teamSessions.id, teamSessionId)),
        },
      ];
}

async function plannedSessionTexts(
  db: FundDb,
  page: string,
  editor: Editor,
): Promise<EditableText[]> {
  const waiting = await waitingPlannedStarts(db, editor.now);
  const rows = await db
    .select()
    .from(plannedStarts)
    .where(
      inArray(
        plannedStarts.id,
        waiting.map(({ id }) => id),
      ),
    )
    .orderBy(asc(plannedStarts.startAt), asc(plannedStarts.id))
    .for("update");
  const texts: EditableText[] = [];
  for (const { id, reason, teamSessionId, createdAt } of rows) {
    if (await canReword(db, { teamSessionId, writtenAt: createdAt }, editor)) {
      texts.push({
        name: `reason of planned session ${id}`,
        text: reason,
        pages: [page],
        save: (words) =>
          db
            .update(plannedStarts)
            .set({ reason: words })
            .where(eq(plannedStarts.id, id)),
      });
    }
  }
  return texts;
}

/**
 * The texts behind a page whose words can still change. A page of a stock or
 * a view, whichever part it is, stands for the whole of its current case or
 * view, and its questions part for the questions. It locks the rows until
 * the caller's transaction ends, so that two edits run one after the other.
 */
export async function editableTexts(
  db: FundDb,
  { path, subject }: SitePage,
  editor: Editor,
): Promise<EditableText[]> {
  switch (subject?.kind) {
    case "stock": {
      const symbol = subject.symbol.toUpperCase();
      return subject.part === "questions"
        ? questionTexts(db, eq(researchQuestions.symbol, symbol), editor)
        : caseTexts(db, symbol, editor);
    }
    case "view": {
      const name = riskKey(subject.name);
      return subject.part === "questions"
        ? questionTexts(db, eq(researchQuestions.view, name), editor)
        : viewTexts(db, name, editor);
    }
    case "session":
      return subject.id === editor.teamSessionId
        ? summaryTexts(db, editor)
        : [];
    case undefined:
      break;
  }
  switch (path) {
    case "/":
      return summaryTexts(db, editor);
    case "/research/questions":
      return questionTexts(db, undefined, editor);
    case "/research/cash":
      return cashViewTexts(db, path, editor);
    case "/research/screen":
      return screenTexts(db, path, editor);
    case "/manager":
      return plannedSessionTexts(db, path, editor);
    default:
      return [];
  }
}
