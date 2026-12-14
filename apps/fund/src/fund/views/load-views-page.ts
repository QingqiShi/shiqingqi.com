import "server-only";
import { asc, desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investmentCases } from "../decisions/decisions-schema.ts";
import {
  loadCurrentViews,
  viewRecord,
  type ViewRecord,
} from "../decisions/load-current-views.ts";
import { type IdealSource, loadLatestIdeal } from "./load-latest-ideal.ts";

/**
 * A view as the market view page shows it, with the stocks whose current
 * case rests on it and does not pass. `targetPct` is the weight that the
 * latest ideal portfolio rests on it, in percent of the net asset value,
 * or null when it rests none. `notInIdeal` marks a held view that the
 * portfolio rests none on.
 */
export type ViewView = ViewRecord & {
  cases: string[];
  targetPct: number | null;
  notInIdeal: boolean;
};

export interface ViewsPage {
  held: ViewView[];
  dropped: ViewView[];
  /** Where the targets come from, with each stock's; null before the first ideal portfolio. */
  ideal: (IdealSource & { targetPctBySymbol: Record<string, number> }) | null;
}

/** The current version of every view, the held ones and the dropped ones, each by name. */
export async function loadViewsPage(db: FundDb): Promise<ViewsPage> {
  const [views, cases, ideal] = await Promise.all([
    loadCurrentViews(db),
    db
      .selectDistinctOn([investmentCases.symbol], {
        symbol: investmentCases.symbol,
        decision: investmentCases.decision,
        views: investmentCases.views,
      })
      .from(investmentCases)
      .orderBy(asc(investmentCases.symbol), desc(investmentCases.version)),
    loadLatestIdeal(db),
  ]);
  const resting = new Map<string, string[]>();
  for (const entry of cases) {
    if (entry.decision === "pass") continue;
    for (const view of entry.views) {
      resting.set(view, [...(resting.get(view) ?? []), entry.symbol]);
    }
  }
  const viewPct = ideal?.viewPctByName ?? null;
  const withCases = views.map((row): ViewView => ({
    ...viewRecord(row),
    cases: resting.get(row.name) ?? [],
    targetPct: viewPct?.get(row.name) ?? null,
    notInIdeal:
      viewPct !== null && row.status === "held" && !viewPct.has(row.name),
  }));
  return {
    held: withCases.filter((view) => view.status === "held"),
    dropped: withCases.filter((view) => view.status === "dropped"),
    ideal:
      ideal === null
        ? null
        : {
            ...ideal.source,
            targetPctBySymbol: Object.fromEntries(ideal.targetPctBySymbol),
          },
  };
}
