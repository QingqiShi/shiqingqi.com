import { UnusablePricesError } from "./unusable-prices-error.ts";

/** A fetch from the market data source that failed. An agent reads it. */
export interface DataFailure {
  symbol: string;
  failed: "prices";
  /** What the source or the check said. */
  error: string;
  /** What this means for the stored data and what to do. */
  note: string;
  /** Only when the source gave an answer that the server cannot use, which asking again does not change. */
  final?: true;
}

export function dataFailure(
  symbol: string,
  failed: DataFailure["failed"],
  error: unknown,
): DataFailure {
  if (error instanceof UnusablePricesError) {
    return {
      symbol,
      failed,
      error: error.message,
      note: `${error.message} Asking again does not change this.`,
      final: true,
    };
  }
  return {
    symbol,
    failed,
    error: error instanceof Error ? error.message : String(error),
    note: `The market data source did not give the bars, dividends and splits of ${symbol}, so what is stored of them may be stale or missing. To try again, ask for the prices of ${symbol} with refresh: true.`,
  };
}
