import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { loadLatestIdealPortfolio } from "../decisions/write-ideal-portfolio.ts";

/** The session whose ideal portfolio a page's targets come from, and when the portfolio manager wrote it. */
export interface IdealSource {
  teamSessionId: string;
  writtenAt: string;
}

/** The newest ideal portfolio as the investor's pages read it, in percent of the net asset value. */
export interface LatestIdeal {
  source: IdealSource;
  /** Each stock in the ideal portfolio. */
  targetPctBySymbol: Map<string, number>;
  /** The weight resting on each view, as the server worked it out when the portfolio was written; null for a portfolio written before cases named views. */
  viewPctByName: Map<string, number> | null;
}

export async function loadLatestIdeal(db: FundDb): Promise<LatestIdeal | null> {
  const row = await loadLatestIdealPortfolio(db);
  if (row === null) return null;
  return {
    source: {
      teamSessionId: row.teamSessionId,
      writtenAt: row.writtenAt.toISOString(),
    },
    targetPctBySymbol: new Map(
      row.items.map((item) => [item.symbol, item.weight * 100]),
    ),
    viewPctByName:
      row.viewWeights === null
        ? null
        : new Map(
            row.viewWeights.byView.map((entry) => [
              entry.view,
              entry.weight * 100,
            ]),
          ),
  };
}
