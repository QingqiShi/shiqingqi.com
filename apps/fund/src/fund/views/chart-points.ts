import type { ChartPoint } from "../ui/nav-plot.tsx";
import type { HistoryPoint } from "./load-fund-state.ts";

/** The points of the value chart, with only what it reads of each. */
export function chartPoints(history: readonly HistoryPoint[]): ChartPoint[] {
  return history.map(
    ({ date, nav, teamExpenses, benchmark, returnPct, benchmarkPct, now }) => ({
      date,
      nav,
      teamExpenses,
      benchmark,
      returnPct,
      benchmarkPct,
      now,
    }),
  );
}
