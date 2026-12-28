import { asc, desc, eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investmentViews, type InvestmentView } from "./decisions-schema.ts";
import { reasoningOf } from "./reasoning-of.ts";
import { riskKey } from "./risk-key.ts";

/** The earliest date among the signals of a held view; null for a dropped view, whose signals no one watches. */
export function nextSignalBy(row: InvestmentView): string | null {
  if (row.status !== "held") return null;
  return row.signals.reduce<string | null>(
    (earliest, { checkBy }) =>
      earliest === null || checkBy < earliest ? checkBy : earliest,
    null,
  );
}

/** A view version as the agents and the pages read it. */
export function viewRecord(row: InvestmentView) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    version: row.version,
    status: row.status,
    writtenAt: row.writtenAt.toISOString(),
    writtenBy: row.writtenBy,
    teamSessionId: row.teamSessionId,
    claim: row.claim,
    marketBelieves: row.marketBelieves,
    reasoning: reasoningOf(row),
    fundDoes: row.fundDoes,
    signals: row.signals,
    nextSignalBy: nextSignalBy(row),
    checkOn: row.checkOn,
    confidence: row.confidence,
    counterCase: row.counterCase,
    counterAnswer: row.counterAnswer,
    dropReason: row.dropReason,
    outcome:
      row.outcome === null
        ? null
        : {
            result: row.outcome,
            note: row.outcomeNote,
            at: row.outcomeAt?.toISOString() ?? null,
          },
  };
}

export type ViewRecord = ReturnType<typeof viewRecord>;

/**
 * A view in the list of all views. What the view says is left out on purpose,
 * as in the list of cases.
 */
export function listedView(row: InvestmentView) {
  const { name, title, version } = row;
  const listed = {
    name,
    title,
    version,
    writtenAt: row.writtenAt.toISOString(),
  };
  return row.status === "dropped"
    ? listed
    : {
        ...listed,
        confidence: row.confidence,
        checkOn: row.checkOn,
        nextSignalBy: nextSignalBy(row),
      };
}

/** One line for a version that is not the current one: enough to choose it by, and to score it. */
export function viewVersionLine(row: InvestmentView) {
  return {
    version: row.version,
    id: row.id,
    status: row.status,
    writtenAt: row.writtenAt.toISOString(),
    confidence: row.confidence,
    checkOn: row.checkOn,
    outcome: row.outcome,
  };
}

/** The current version of every view, by name. */
export async function loadCurrentViews(db: FundDb): Promise<InvestmentView[]> {
  return db
    .selectDistinctOn([investmentViews.name])
    .from(investmentViews)
    .orderBy(asc(investmentViews.name), desc(investmentViews.version));
}

/** Every version of one view, newest first. */
export async function loadViewHistory(
  db: FundDb,
  name: string,
): Promise<InvestmentView[]> {
  return db
    .select()
    .from(investmentViews)
    .where(eq(investmentViews.name, riskKey(name)))
    .orderBy(desc(investmentViews.version));
}

/** The name, status and title of the current version of each of `names` that has a view. A transaction can call it. */
async function currentVersionsOf(db: FundDb, names: readonly string[]) {
  if (names.length === 0) return [];
  return db
    .selectDistinctOn([investmentViews.name], {
      name: investmentViews.name,
      status: investmentViews.status,
      title: investmentViews.title,
    })
    .from(investmentViews)
    .where(inArray(investmentViews.name, [...new Set(names)]))
    .orderBy(asc(investmentViews.name), desc(investmentViews.version));
}

/** The status of the current version of each of `names`, by name. A name with no view is missing. A transaction can call it. */
export async function currentViewsOf(
  db: FundDb,
  names: readonly string[],
): Promise<Map<string, InvestmentView["status"]>> {
  const rows = await currentVersionsOf(db, names);
  return new Map(rows.map((row) => [row.name, row.status]));
}

/** The title of the current version of each of `names`, by name, for each view whose current version has one. */
export async function loadViewTitles(
  db: FundDb,
  names: readonly string[],
): Promise<Record<string, string>> {
  const rows = await currentVersionsOf(db, names);
  return Object.fromEntries(
    rows.flatMap(({ name, title }) => (title === null ? [] : [[name, title]])),
  );
}
