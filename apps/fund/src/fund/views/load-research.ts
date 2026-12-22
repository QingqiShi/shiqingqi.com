import "server-only";
import { asc, desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { aheadPct } from "../decisions/annualised-return-pct.ts";
import {
  cashViews,
  investmentCases,
  investmentViews,
  type CaseCondition,
} from "../decisions/decisions-schema.ts";
import { cashViewRecord } from "../decisions/load-cash-views.ts";
import { trackCases } from "../decisions/load-current-cases.ts";
import { readRecordPrices } from "../decisions/read-record-prices.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { MarketProvider } from "../market/types.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { marketToday } from "./market-today.ts";

interface ResearchStock {
  symbol: string;
  name: string;
}

export interface WatchedStock extends ResearchStock {
  /** The earliest date on which what the fund waits for can be checked; null when nothing has a date. */
  nextCheckBy: string | null;
}

export interface PassedStock extends ResearchStock {
  /** How the stock and the S&P 500 have moved since the fund passed on it, in percent. */
  returnPct: number | null;
  sp500Pct: number | null;
  isHeld: boolean;
}

export type ViewRowView = Pick<
  typeof investmentViews.$inferSelect,
  "id" | "name" | "title" | "confidence" | "checkOn" | "outcome"
>;

export interface ResearchPage {
  views: ViewRowView[];
  droppedViews: number;
  /** Stocks with a case to own that the fund does not hold. */
  toBuy: ResearchStock[];
  /** Stocks on watch that the fund does not hold. */
  watched: WatchedStock[];
  /** Every stock whose current case passes on it, the best return against the S&P 500 first. */
  passed: PassedStock[];
  /** How many of `passed` beat the S&P 500 since. */
  passedAhead: number;
  /** The newest cash view: the date that it is judged from, and how it was judged. Null when there is none. */
  cashView: Pick<typeof cashViews.$inferSelect, "checkOn" | "outcome"> | null;
}

function earliestCheck(conditions: readonly CaseCondition[] | null) {
  const dates = (conditions ?? []).flatMap(({ checkBy }) =>
    checkBy === null ? [] : [checkBy],
  );
  return dates.sort().at(0) ?? null;
}

function ahead(stock: PassedStock): number {
  return aheadPct(stock.returnPct, stock.sp500Pct) ?? -Infinity;
}

/** The current version of every view, by status. */
export async function loadViewRows(
  db: FundDb,
): Promise<Record<"held" | "dropped", ViewRowView[]>> {
  const rows = await db
    .selectDistinctOn([investmentViews.name], {
      id: investmentViews.id,
      name: investmentViews.name,
      title: investmentViews.title,
      confidence: investmentViews.confidence,
      checkOn: investmentViews.checkOn,
      outcome: investmentViews.outcome,
      status: investmentViews.status,
    })
    .from(investmentViews)
    .orderBy(asc(investmentViews.name), desc(investmentViews.version));
  const ofStatus = (status: "held" | "dropped") =>
    rows.filter((row) => row.status === status);
  return { held: ofStatus("held"), dropped: ofStatus("dropped") };
}

/** The team's views and the stocks it wants to buy, watches and passed on. It reads no text of a case, because the rows show none. */
export async function loadResearch(
  db: FundDb,
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<ResearchPage> {
  const today = marketToday(now);
  const [views, cases, ledger, cash] = await Promise.all([
    loadViewRows(db),
    db
      .selectDistinctOn([investmentCases.symbol], {
        symbol: investmentCases.symbol,
        decision: investmentCases.decision,
        waitingFor: investmentCases.waitingFor,
        priceAtWriting: investmentCases.priceAtWriting,
        priceDate: investmentCases.priceDate,
      })
      .from(investmentCases)
      .orderBy(asc(investmentCases.symbol), desc(investmentCases.version)),
    loadLedger(db),
    db
      .select({ checkOn: cashViews.checkOn, outcome: cashViews.outcome })
      .from(cashViews)
      .orderBy(desc(cashViews.writtenAt), desc(cashViews.id))
      .limit(1),
  ]);
  const { positions } = derivePortfolio({ ...ledger, asOf: today });
  const held = new Set(positions.map((position) => position.symbol));
  const [instruments, trackedPasses] = await Promise.all([
    getInstruments(db, { symbols: cases.map((row) => row.symbol) }),
    trackCases(
      db,
      cases.filter((row) => row.decision === "pass"),
      { provider, now, today },
    ),
  ]);
  const nameOf = new Map(instruments.map((row) => [row.symbol, row.name]));
  const stock = ({ symbol }: { symbol: string }): ResearchStock => ({
    symbol,
    name: nameOf.get(symbol) ?? symbol,
  });
  const passed = trackedPasses
    .map((entry): PassedStock => ({
      ...stock(entry.row),
      returnPct: entry.returnSinceWrittenPct,
      sp500Pct: entry.sp500ReturnSinceWrittenPct,
      isHeld: held.has(entry.row.symbol),
    }))
    .sort((a, b) => ahead(b) - ahead(a));
  return {
    views: views.held,
    droppedViews: views.dropped.length,
    toBuy: cases
      .filter((row) => row.decision === "own" && !held.has(row.symbol))
      .map(stock),
    watched: cases
      .filter((row) => row.decision === "watch" && !held.has(row.symbol))
      .map((row) => ({
        ...stock(row),
        nextCheckBy: earliestCheck(row.waitingFor),
      })),
    passed,
    passedAhead: passed.filter((entry) => ahead(entry) > 0).length,
    cashView: cash.at(0) ?? null,
  };
}

/** The newest cash view, with how the S&P 500 has moved since; null when there is none. */
export async function loadNewestCashView(
  db: FundDb,
  { provider, now }: { provider: MarketProvider; now: Date },
) {
  const newest = (
    await db
      .select()
      .from(cashViews)
      .orderBy(desc(cashViews.writtenAt), desc(cashViews.id))
      .limit(1)
  ).at(0);
  if (newest === undefined) return null;
  const prices = await readRecordPrices(db, {
    symbols: [],
    since: null,
    provider,
    now,
    today: marketToday(now),
  });
  return cashViewRecord(newest, prices.latest(BENCHMARK_SYMBOL));
}
