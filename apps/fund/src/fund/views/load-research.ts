import "server-only";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { caseReasonColumn } from "../decisions/case-reason-column.ts";
import { aheadPct } from "../decisions/change-pct.ts";
import {
  cashViews,
  investmentCases,
  investmentViews,
} from "../decisions/decisions-schema.ts";
import { cashViewRecord } from "../decisions/load-cash-views.ts";
import { trackCases } from "../decisions/load-current-cases.ts";
import { nextCheck } from "../decisions/next-check.ts";
import { readRecordPrices } from "../decisions/read-record-prices.ts";
import { reasoningOf } from "../decisions/reasoning-of.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import type { MarketProvider } from "../market/types.ts";
import { MARKET_VIEW } from "../runner/runner-tool-inputs.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { layOutMap } from "../ui/lay-out-map.ts";
import { SMALL_MAP_SCALE } from "../ui/small-map-scale.ts";
import type { SmallMapData } from "../ui/small-map.tsx";
import { loadFundNow } from "./load-fund-state.ts";
import { marketToday } from "./market-today.ts";
import { heldOn, stocksOn, weightOf, type HeldStock } from "./stocks-on.ts";

interface ResearchStock {
  symbol: string;
  name: string;
}

/** A stock with a case to own, or on watch, that the fund does not hold. */
export interface UnboughtStock extends ResearchStock {
  /** The fund wants to buy it now; else it only watches it. */
  isToBuy: boolean;
  /** The next date on which what the fund waits for can be checked, or the last one when all have passed; null when nothing has a date. */
  nextCheckBy: string | null;
  conclusion: string | null;
  /** The reason in full, only for a case without a conclusion. */
  reason: string | null;
}

export interface PassedStock extends ResearchStock {
  /** How far the stock is ahead of the S&P 500 since the fund passed on it, in percentage points; null when a price is missing. */
  aheadPct: number | null;
  isHeld: boolean;
}

export type ViewRowView = Pick<
  typeof investmentViews.$inferSelect,
  "id" | "name" | "title" | "confidence" | "checkOn" | "outcome"
>;

export interface HeldView extends ViewRowView {
  /** The holdings whose current case rests on the view, the largest first. */
  holdings: HeldStock[];
}

/** The view of the whole market, with its map in small. */
export interface MarketView extends ViewRowView {
  map: SmallMapData;
}

export interface ResearchPage {
  /** Today's date in New York. */
  today: string;
  /** The view of the whole market; null when the manager holds none. */
  market: MarketView | null;
  /** The other views that the manager holds, the one with the most of the fund on it first. */
  views: HeldView[];
  droppedViews: number;
  /** The stocks to buy, then the watched ones, the soonest check first. */
  unbought: UnboughtStock[];
  /** Every stock whose current case passes on it, the best against the S&P 500 first. */
  passed: PassedStock[];
  /** The newest cash view: the date that it is judged from, and how it was judged. Null when there is none. */
  cashView: Pick<typeof cashViews.$inferSelect, "checkOn" | "outcome"> | null;
}

/** To buy before watched, then the soonest date first, and a stock with no date last. */
function byTurn(a: UnboughtStock, b: UnboughtStock): number {
  if (a.isToBuy !== b.isToBuy) return a.isToBuy ? -1 : 1;
  if (a.nextCheckBy === b.nextCheckBy) return a.symbol.localeCompare(b.symbol);
  if (a.nextCheckBy === null) return 1;
  if (b.nextCheckBy === null) return -1;
  return a.nextCheckBy.localeCompare(b.nextCheckBy);
}

/** What the list of the stocks not bought shows of the cases with these ids. */
async function unboughtRows(db: FundDb, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const { conclusion } = investmentCases;
  return db
    .select({
      symbol: investmentCases.symbol,
      decision: investmentCases.decision,
      waitingFor: investmentCases.waitingFor,
      conclusion,
      reason: sql<
        string | null
      >`case when ${conclusion} is null then ${caseReasonColumn} end`,
    })
    .from(investmentCases)
    .where(inArray(investmentCases.id, [...ids]));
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

/** The map of a version of a view, in small. */
async function loadSmallMap(db: FundDb, id: string): Promise<SmallMapData> {
  const [row] = await db
    .select({
      name: investmentViews.name,
      version: investmentViews.version,
      reasoning: investmentViews.reasoning,
      chain: investmentViews.chain,
      weakestLink: investmentViews.weakestLink,
    })
    .from(investmentViews)
    .where(eq(investmentViews.id, id));
  const reasoning = reasoningOf(row);
  const { step, from } = reasoning.weakest;
  return {
    layout: layOutMap(reasoning, SMALL_MAP_SCALE),
    pushes: Object.fromEntries(
      reasoning.steps.map(({ id: stepId, push }) => [stepId, push]),
    ),
    weakest: { step, from },
  };
}

/** The team's views, what the fund has on each, and the stocks it wants to buy, watches and passed on. */
export async function loadResearch(
  db: FundDb,
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<ResearchPage> {
  const today = marketToday(now);
  const [views, cases, fund, cash] = await Promise.all([
    loadViewRows(db),
    db
      .selectDistinctOn([investmentCases.symbol], {
        id: investmentCases.id,
        symbol: investmentCases.symbol,
        decision: investmentCases.decision,
        views: investmentCases.views,
        priceAtWriting: investmentCases.priceAtWriting,
        priceDate: investmentCases.priceDate,
      })
      .from(investmentCases)
      .orderBy(asc(investmentCases.symbol), desc(investmentCases.version)),
    loadFundNow(db, { today }),
    db
      .select({ checkOn: cashViews.checkOn, outcome: cashViews.outcome })
      .from(cashViews)
      .orderBy(desc(cashViews.writtenAt), desc(cashViews.id))
      .limit(1),
  ]);
  const { positions } = fund.portfolio;
  const held = new Set(positions.map((position) => position.symbol));
  const market = views.held.find(({ name }) => name === MARKET_VIEW);
  const [unbought, trackedPasses, map] = await Promise.all([
    unboughtRows(
      db,
      cases
        .filter((row) => row.decision !== "pass" && !held.has(row.symbol))
        .map((row) => row.id),
    ),
    trackCases(
      db,
      cases.filter((row) => row.decision === "pass"),
      { provider, now, today },
    ),
    market === undefined ? null : loadSmallMap(db, market.id),
  ]);
  const instrumentFor = instrumentOf(fund.instruments);
  const stock = ({ symbol }: { symbol: string }): ResearchStock => ({
    symbol,
    name: instrumentFor(symbol).name,
  });
  return {
    today,
    market: market === undefined || map === null ? null : { ...market, map },
    views: views.held
      .filter((view) => view !== market)
      .map((view) => ({
        ...view,
        holdings: heldOn(stocksOn(view.name, cases, positions)),
      }))
      .sort((a, b) => weightOf(b.holdings) - weightOf(a.holdings)),
    droppedViews: views.dropped.length,
    unbought: unbought
      .map(({ symbol, decision, waitingFor, conclusion, reason }) => ({
        ...stock({ symbol }),
        isToBuy: decision === "own",
        nextCheckBy: nextCheck(waitingFor ?? [], today)?.checkBy ?? null,
        conclusion,
        reason,
      }))
      .sort(byTurn),
    passed: trackedPasses
      .map((entry): PassedStock => ({
        ...stock(entry.row),
        aheadPct: aheadPct(
          entry.returnSinceWrittenPct,
          entry.sp500ReturnSinceWrittenPct,
        ),
        isHeld: held.has(entry.row.symbol),
      }))
      .sort((a, b) => (b.aheadPct ?? -Infinity) - (a.aheadPct ?? -Infinity)),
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
