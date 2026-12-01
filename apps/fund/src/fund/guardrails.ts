/**
 * The owner's fixed numbers. The platform enforces the hard rules with them;
 * no seat can change them.
 */
export const GUARDRAILS = {
  /** Put in once, on the day the fund starts, and converted to USD that day. */
  startingCapitalGbp: 20_000,
  /** Calendar days from the fill date, for each lot, with no exception. */
  minHoldDays: 30,
  /** The broker's fixed rate for US stocks, there to hold back frequent trading: USD for one share. */
  commissionPerShareUsd: 0.005,
  /** The least an order pays, in USD. */
  commissionMinimumUsd: 1,
  /** The most an order pays, as a share of its value. It wins over the minimum. */
  commissionMaximumShare: 0.01,
  /** The US withholding tax taken from each dividend, as a share of the gross. */
  dividendWithholdingTax: 0.15,
} as const;

/** The S&P 500, in USD. */
export const BENCHMARK_SYMBOL = "^GSPC";

/** USD for one GBP: used only to convert the starting deposit. */
export const FX_SYMBOL = "GBPUSD=X";

/** The exchange whose dates the fund's prices are keyed by. */
export const MARKET_TIME_ZONE = "America/New_York";
