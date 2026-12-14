import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { getBook } from "../book/get-book.ts";
import { caseRecord } from "../decisions/case-record.ts";
import { cashViewRecord, loadCashViews } from "../decisions/load-cash-views.ts";
import {
  loadCaseHistory,
  loadCurrentCases,
  type TrackedCase,
} from "../decisions/load-current-cases.ts";
import { loadViewTitles } from "../decisions/load-current-views.ts";
import { addDays } from "../ledger/add-days.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { MarketProvider } from "../market/types.ts";
import { type IdealSource, loadLatestIdeal } from "./load-latest-ideal.ts";
import { marketToday } from "./market-today.ts";

/** A case version as a page shows it. */
export type CaseView = ReturnType<typeof caseRecord> & {
  latestClose: { close: number; date: string } | null;
  returnSinceWrittenPct: number | null;
  sp500ReturnSinceWrittenPct: number | null;
};

/**
 * A current case on the Cases page, with the fund's weight in the stock and
 * the latest ideal portfolio's, in percent of the net asset value.
 * `targetPct` is null when the stock is not in that portfolio, or there is
 * none.
 */
export type CurrentCaseView = CaseView & {
  weightPct: number;
  targetPct: number | null;
};

export type CashViewView = ReturnType<typeof cashViewRecord>;

export interface CasesPage {
  today: string;
  /** The newest cash view, or null when there is none. */
  cashView: CashViewView | null;
  /** Where the targets come from; null before the first ideal portfolio. */
  ideal: IdealSource | null;
  own: CurrentCaseView[];
  watch: CurrentCaseView[];
  pass: CurrentCaseView[];
}

function caseView(
  entry: TrackedCase,
  price: number | null,
  from: string,
): CaseView {
  return {
    ...caseRecord(entry.row, price, from),
    latestClose: entry.latest,
    returnSinceWrittenPct: entry.returnSinceWrittenPct,
    sp500ReturnSinceWrittenPct: entry.sp500ReturnSinceWrittenPct,
  };
}

/** The current cases by decision, each with its scenarios as yearly returns from the latest close, and the newest cash view. */
export async function loadCasesPage(
  db: FundDb,
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<CasesPage> {
  const today = marketToday(now);
  const deps = { provider, now, today };
  const [cases, cashViews, book, ideal] = await Promise.all([
    loadCurrentCases(db, deps),
    loadCashViews(db, deps),
    getBook(db, { date: addDays(today, 1), asOf: today }),
    loadLatestIdeal(db),
  ]);
  const weights = new Map(
    book.positions.map((position) => [position.symbol, position.weightPct]),
  );
  const views = cases.map((entry): CurrentCaseView => ({
    ...caseView(entry, entry.latestInUnitsWritten, today),
    weightPct: weights.get(entry.row.symbol) ?? 0,
    targetPct: ideal?.targetPctBySymbol.get(entry.row.symbol) ?? null,
  }));
  const newest = cashViews.views.at(0);
  return {
    today,
    cashView:
      newest === undefined
        ? null
        : cashViewRecord(newest, cashViews.benchmarkNow),
    ideal: ideal?.source ?? null,
    own: views.filter((view) => view.decision === "own"),
    watch: views.filter((view) => view.decision === "watch"),
    pass: views.filter((view) => view.decision === "pass"),
  };
}

export interface CaseHistoryPage {
  symbol: string;
  name: string | null;
  /** Newest first. Each version's scenarios are yearly returns from the price it was written at. */
  versions: CaseView[];
  /** The title of each view that a version rests on, by name, where the view has one. */
  viewTitles: Record<string, string>;
}

/** Every version of one stock's case; null when the stock has no case. */
export async function loadCaseHistoryPage(
  db: FundDb,
  symbol: string,
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<CaseHistoryPage | null> {
  const versions = await loadCaseHistory(db, symbol, {
    provider,
    now,
    today: marketToday(now),
  });
  const first = versions.at(0);
  if (first === undefined) return null;
  const [instruments, viewTitles] = await Promise.all([
    getInstruments(db, { symbols: [first.row.symbol] }),
    loadViewTitles(
      db,
      versions.flatMap((entry) => entry.row.views),
    ),
  ]);
  const instrument = instruments.at(0);
  return {
    symbol: first.row.symbol,
    name: instrument?.name ?? null,
    versions: versions.map((entry) =>
      caseView(entry, entry.row.priceAtWriting, entry.row.priceDate),
    ),
    viewTitles,
  };
}
