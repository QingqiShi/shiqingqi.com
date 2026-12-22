import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  investmentCases,
  investmentViews,
} from "../decisions/decisions-schema.ts";
import {
  viewRecord,
  type ViewRecord,
} from "../decisions/load-current-views.ts";
import { riskKey } from "../decisions/risk-key.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadFundNow } from "./load-fund-state.ts";

/** The current version of a view; null when no view has the name. */
export async function loadView(
  db: FundDb,
  name: string,
): Promise<ViewRecord | null> {
  const row = (
    await db
      .select()
      .from(investmentViews)
      .where(eq(investmentViews.name, riskKey(name)))
      .orderBy(desc(investmentViews.version))
      .limit(1)
  ).at(0);
  return row === undefined ? null : viewRecord(row);
}

export interface StockOnView {
  symbol: string;
  name: string;
  /** Its share of the fund at the last closes; null when the fund does not hold it. */
  weightPct: number | null;
}

/** The stocks whose current case rests on the view and does not pass, the largest holding first. */
export async function loadStocksOnView(
  db: FundDb,
  view: string,
): Promise<StockOnView[]> {
  const current = db
    .selectDistinctOn([investmentCases.symbol], {
      symbol: investmentCases.symbol,
      decision: investmentCases.decision,
      views: investmentCases.views,
    })
    .from(investmentCases)
    .orderBy(asc(investmentCases.symbol), desc(investmentCases.version))
    .as("current_cases");
  const rows = await db
    .select({ symbol: current.symbol, decision: current.decision })
    .from(current)
    .where(sql`${current.views} @> ${JSON.stringify([view])}::jsonb`);
  const symbols = rows
    .filter((row) => row.decision !== "pass")
    .map((row) => row.symbol);
  if (symbols.length === 0) return [];
  const fund = await loadFundNow(db);
  const weights = new Map(
    fund.portfolio.positions.map(({ symbol, weightPct }) => [
      symbol,
      weightPct,
    ]),
  );
  const instrumentFor = instrumentOf(fund.instruments);
  return symbols
    .map((symbol) => ({
      symbol,
      name: instrumentFor(symbol).name,
      weightPct: weights.get(symbol) ?? null,
    }))
    .sort((a, b) => (b.weightPct ?? 0) - (a.weightPct ?? 0));
}
