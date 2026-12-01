/** A fetch from the market data source that failed. A seat reads it. */
export interface DataFailure {
  symbol: string;
  failed: "prices";
  /** What the source or the check said. */
  error: string;
  /** What this means for the stored data and what to do. */
  note: string;
}

export function dataFailure(
  symbol: string,
  failed: DataFailure["failed"],
  error: unknown,
): DataFailure {
  return {
    symbol,
    failed,
    error: error instanceof Error ? error.message : String(error),
    note: `The market data source did not give the bars, dividends and splits of ${symbol}, so what is stored of them may be stale or missing. To try again, ask for the prices of ${symbol} with refresh: true.`,
  };
}
