import "server-only";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  investmentCases,
  investmentViews,
  type InvestmentView,
} from "../decisions/decisions-schema.ts";
import {
  viewRecord,
  type ViewRecord,
} from "../decisions/load-current-views.ts";
import { riskKey } from "../decisions/risk-key.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadFundNow } from "./load-fund-state.ts";
import { stocksOn, type StockOn } from "./stocks-on.ts";

/** The current version of a view, or the draft of one; null when no view has the name. */
export async function loadView(
  db: FundDb,
  name: string,
  draft: InvestmentView | null,
): Promise<ViewRecord | null> {
  if (draft?.name === riskKey(name)) return viewRecord(draft);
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

interface StockOnView extends StockOn {
  name: string;
}

/** The stocks whose current case rests on the view and does not pass, the largest holding first. */
export async function loadStocksOnView(
  db: FundDb,
  name: string,
): Promise<StockOnView[]> {
  const view = riskKey(name);
  const current = db
    .selectDistinctOn([investmentCases.symbol], {
      symbol: investmentCases.symbol,
      decision: investmentCases.decision,
      views: investmentCases.views,
    })
    .from(investmentCases)
    .orderBy(asc(investmentCases.symbol), desc(investmentCases.version))
    .as("current_cases");
  const cases = await db
    .select()
    .from(current)
    .where(
      and(
        ne(current.decision, "pass"),
        sql`${current.views} @> ${JSON.stringify([view])}::jsonb`,
      ),
    );
  if (cases.length === 0) return [];
  const fund = await loadFundNow(db);
  const instrumentFor = instrumentOf(fund.instruments);
  return stocksOn(view, cases, fund.portfolio.positions).map((stock) => ({
    ...stock,
    name: instrumentFor(stock.symbol).name,
  }));
}
