import type { LiveValuation } from "../views/load-live-valuation.ts";
import { useLiveValuation } from "./live-prices.tsx";

export interface FundNowFigures {
  /** Before the team's expenses are taken off. */
  nav: number;
  teamExpenses: number;
  returnPct: number | null;
  benchmarkPct: LiveValuation["benchmarkPct"];
}

/** The fund's figures at the closes until `LivePrices` has the latest prices, then at those. */
export function useFundNow(atClose: FundNowFigures): FundNowFigures {
  return useLiveValuation() ?? atClose;
}
