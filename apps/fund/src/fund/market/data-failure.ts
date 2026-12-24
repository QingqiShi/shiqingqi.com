import { UnusablePricesError } from "./unusable-prices-error.ts";

/** A fetch from the market data source that failed. An agent reads it. */
export interface DataFailure {
  symbol: string;
  failed: "prices" | "payDate";
  /** The error message of the source, or of the check on the source's answer. */
  error: string;
  /** What the failure means for the stored data, and what to do about it. */
  note: string;
  /** Set when the source answered with data the server cannot use. Asking again gets the same answer. */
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
      note: `${error.message} Asking again gets the same answer.`,
      final: true,
    };
  }
  return {
    symbol,
    failed,
    error: error instanceof Error ? error.message : String(error),
    note:
      failed === "payDate"
        ? `The market data source did not give the day that ${symbol} pays its dividend. The next refresh asks again.`
        : `The market data source did not give the bars, dividends and splits of ${symbol}, so the stored ones may be stale or missing. To try again, call get_data with dataset "prices", symbols ["${symbol}"] and refresh: true.`,
  };
}
