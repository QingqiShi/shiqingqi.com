import { desc, gte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { roundTenth } from "../decisions/annualised-return-pct.ts";
import { cashViews, screenCriteria } from "../decisions/decisions-schema.ts";
import { navClose } from "../ledger/nav-close.ts";
import { CASH_VIEW_ABOVE_PCT } from "../runner/runner-tool-inputs.ts";
import type { TeamSession } from "../types.ts";
import { loadFundState } from "../views/load-fund-state.ts";

/** What a team session must have before it ends. */
export interface SessionChecks {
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
  /** True when the portfolio manager has set conditions for the fund's screen, which cannot run without them. */
  screenHasConditions: boolean;
  /** True when the portfolio manager has written the summary of the team session. */
  hasSummary: boolean;
}

/**
 * When cash at the latest close is above 10% of the net asset value,
 * whether a cash view has a check date that has not passed; whether the
 * fund's screen has conditions; and whether the session has a summary.
 */
export async function loadSessionChecks(
  db: FundDb,
  {
    today,
    teamSession,
  }: { today: string; teamSession: Pick<TeamSession, "minutes"> },
): Promise<SessionChecks> {
  const state = await loadFundState(db, { today });
  const pct =
    state.start === null ? null : roundTenth(state.portfolio.cashWeightPct);
  const view = (
    await db
      .select({ checkOn: cashViews.checkOn })
      .from(cashViews)
      .where(gte(cashViews.checkOn, today))
      .orderBy(desc(cashViews.checkOn))
      .limit(1)
  ).at(0);
  const criteria = await db
    .select({ id: screenCriteria.id })
    .from(screenCriteria)
    .limit(1);
  return {
    cash: {
      pct,
      asOfClose: navClose(state.portfolio.positions),
      needsView: pct !== null && pct > CASH_VIEW_ABOVE_PCT,
      viewCheckOn: view?.checkOn ?? null,
    },
    screenHasConditions: criteria.length > 0,
    hasSummary: teamSession.minutes !== null,
  };
}
