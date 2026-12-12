import { desc, eq, gte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { roundTenth } from "../decisions/annualised-return-pct.ts";
import { cashViews, idealPortfolios } from "../decisions/decisions-schema.ts";
import { navClose } from "../ledger/nav-close.ts";
import { CASH_VIEW_ABOVE_PCT } from "../runner/runner-tool-inputs.ts";
import { loadFundState } from "../views/load-fund-state.ts";

/** What a team session must have before it ends. */
export interface SessionChecks {
  idealPortfolio: boolean;
  differencesResolved: boolean;
  cash: {
    /** Cash as a percent of the net asset value at the latest close; null before the fund's start. */
    pct: number | null;
    /** The date of that close; null when no holding has one. */
    asOfClose: string | null;
    /** True when `pct` is above the line at which cash needs a view. */
    needsView: boolean;
    /** The latest check date of a cash view that is today or later; null when no cash view has one. */
    viewCheckOn: string | null;
  };
}

/**
 * Whether the team session has its ideal portfolio, whether its differences
 * are resolved, and, when cash at the latest close is above 10% of the net
 * asset value, whether a cash view has a check date that has not passed.
 */
export async function loadSessionChecks(
  db: FundDb,
  { teamSessionId, today }: { teamSessionId: string; today: string },
): Promise<SessionChecks> {
  const ideal = (
    await db
      .select({ differences: idealPortfolios.differences })
      .from(idealPortfolios)
      .where(eq(idealPortfolios.teamSessionId, teamSessionId))
  ).at(0);
  const state = await loadFundState(db, { today });
  const pct =
    state.deposit === null ? null : roundTenth(state.portfolio.cashWeightPct);
  const view = (
    await db
      .select({ checkOn: cashViews.checkOn })
      .from(cashViews)
      .where(gte(cashViews.checkOn, today))
      .orderBy(desc(cashViews.checkOn))
      .limit(1)
  ).at(0);
  return {
    idealPortfolio: ideal !== undefined,
    differencesResolved: ideal?.differences != null,
    cash: {
      pct,
      asOfClose: navClose(state.portfolio.positions),
      needsView: pct !== null && pct > CASH_VIEW_ABOVE_PCT,
      viewCheckOn: view?.checkOn ?? null,
    },
  };
}
