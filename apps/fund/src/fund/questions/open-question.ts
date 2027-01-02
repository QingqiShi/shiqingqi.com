import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import {
  researchQuestions,
  type ResearchQuestion,
} from "../decisions/decisions-schema.ts";
import { currentViewsOf } from "../decisions/load-current-views.ts";
import { riskKey } from "../decisions/risk-key.ts";
import { instruments } from "../fund-schema.ts";
import { latestClose } from "../market/latest-close.ts";
import type { MarketProvider } from "../market/types.ts";
import { ServerError, optionalText, requireText } from "../server-error.ts";
import type { Agent, Instrument } from "../types.ts";

export interface OpenQuestionInput {
  symbol?: string;
  view?: string;
  question: string;
  findings?: string;
}

function stockOf(symbol: string): string {
  return requireText(symbol, "symbol").toUpperCase();
}

/**
 * The part of `open_question` that fetches data, outside a transaction: the
 * instrument to store for a stock that the fund has none for, or null. It
 * denies a symbol that the market data source does not know.
 */
export async function fetchQuestionStock(
  db: FundDb,
  {
    writer,
    symbol,
    provider,
    now,
  }: {
    writer: Pick<Agent, "id" | "role">;
    symbol: string | undefined;
    provider: MarketProvider;
    now: Date;
  },
): Promise<Instrument | null> {
  requirePm(writer, "open a question");
  if (symbol === undefined) return null;
  const { instrument } = await latestClose(db, {
    symbol: stockOf(symbol),
    provider,
    now,
  });
  return instrument;
}

/** Checks that the question is about one stock, or about one view that exists. */
async function readSubject(
  db: FundDb,
  { symbol, view }: Pick<OpenQuestionInput, "symbol" | "view">,
): Promise<Pick<ResearchQuestion, "symbol" | "view">> {
  if (symbol !== undefined && view === undefined) {
    return { symbol: stockOf(symbol), view: null };
  }
  if (view !== undefined && symbol === undefined) {
    const name = riskKey(view);
    if (!(await currentViewsOf(db, [name])).has(name)) {
      throw new ServerError(
        404,
        "no_view",
        `There is no view named ${name}. get_judgements lists the views.`,
      );
    }
    return { symbol: null, view: name };
  }
  throw new ServerError(
    400,
    "question_subject",
    "A question is about one stock or one view. Give symbol or view, and not both.",
  );
}

/** Stores a new open question. `stock` is what `fetchQuestionStock` read. It runs in the tool's transaction. */
export async function openQuestion(
  db: FundDb,
  {
    writer,
    teamSessionId,
    input,
    now,
  }: {
    writer: Pick<Agent, "id" | "role">;
    teamSessionId: string | null;
    input: OpenQuestionInput;
    now: Date;
  },
  stock: Instrument | null,
): Promise<ResearchQuestion> {
  requirePm(writer, "open a question");
  const subject = await readSubject(db, input);
  const question = requireText(input.question, "question");
  const findings = optionalText(input.findings);
  if (stock !== null) {
    await db.insert(instruments).values(stock).onConflictDoNothing();
  }
  const [row] = await db
    .insert(researchQuestions)
    .values({
      ...subject,
      question,
      openedAt: now,
      openedIn: teamSessionId,
      writtenBy: writer.id,
      ...(findings === null
        ? {}
        : { findings, findingsAt: now, findingsIn: teamSessionId }),
    })
    .returning();
  return row;
}
