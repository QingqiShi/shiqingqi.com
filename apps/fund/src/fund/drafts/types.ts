import type {
  CashView,
  InvestmentCase,
  InvestmentView,
  ScreenCriteriaVersion,
} from "../decisions/decisions-schema.ts";

export interface DraftRows {
  case: InvestmentCase;
  view: InvestmentView;
  cashView: CashView;
  screen: ScreenCriteriaVersion;
  summary: { teamSessionId: string; text: string };
}

/** A text of the portfolio manager that is not saved, as the pages would read it if it were. */
export type Draft = {
  [K in keyof DraftRows]: { kind: K; row: DraftRows[K] };
}[keyof DraftRows];
