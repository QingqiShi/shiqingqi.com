import "server-only";
import { asc, desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investmentCases } from "../decisions/decisions-schema.ts";
import {
  loadCurrentViews,
  viewRecord,
  type ViewRecord,
} from "../decisions/load-current-views.ts";

/** A view as the market view page shows it, with the stocks whose current case rests on it and does not pass. */
export type ViewView = ViewRecord & { cases: string[] };

export interface ViewsPage {
  held: ViewView[];
  dropped: ViewView[];
}

/** The current version of every view, the held ones and the dropped ones, each by name. */
export async function loadViewsPage(db: FundDb): Promise<ViewsPage> {
  const [views, cases] = await Promise.all([
    loadCurrentViews(db),
    db
      .selectDistinctOn([investmentCases.symbol], {
        symbol: investmentCases.symbol,
        decision: investmentCases.decision,
        views: investmentCases.views,
      })
      .from(investmentCases)
      .orderBy(asc(investmentCases.symbol), desc(investmentCases.version)),
  ]);
  const resting = new Map<string, string[]>();
  for (const entry of cases) {
    if (entry.decision === "pass") continue;
    for (const view of entry.views) {
      resting.set(view, [...(resting.get(view) ?? []), entry.symbol]);
    }
  }
  const withCases = views.map((row): ViewView => ({
    ...viewRecord(row),
    cases: resting.get(row.name) ?? [],
  }));
  return {
    held: withCases.filter((view) => view.status === "held"),
    dropped: withCases.filter((view) => view.status === "dropped"),
  };
}
