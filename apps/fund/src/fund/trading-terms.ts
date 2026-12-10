/**
 * The user's fixed numbers. The server uses them to enforce the hard rules,
 * and no agent can change them.
 */
export const TRADING_TERMS = {
  /** Calendar days, counted from the fill date, that each lot must be held before it can be sold. There is no exception. */
  minHoldDays: 30,
  /** The broker's fixed commission for US stocks, in USD per share. It discourages frequent trading. */
  commissionPerShareUsd: 0.005,
  /** The minimum commission for an order, in USD. */
  commissionMinimumUsd: 1,
  /** The maximum commission for an order, as a share of its value. It overrides the minimum. */
  commissionMaximumShare: 0.01,
  /** The US withholding tax taken from each dividend, as a share of the gross. */
  dividendWithholdingTax: 0.15,
} as const;

/** The S&P 500, in USD. */
export const BENCHMARK_SYMBOL = "^GSPC";

/** The exchange's time zone. The fund's prices are keyed by dates in it. */
export const MARKET_TIME_ZONE = "America/New_York";
