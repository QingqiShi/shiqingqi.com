/**
 * An answer of the market data source that the server cannot use for
 * `symbol`, which asking again does not change. `message` says why, for an
 * agent to read.
 */
export class UnusablePricesError extends Error {
  readonly symbol: string;

  constructor(symbol: string, message: string) {
    super(message);
    this.name = "UnusablePricesError";
    this.symbol = symbol;
  }
}
