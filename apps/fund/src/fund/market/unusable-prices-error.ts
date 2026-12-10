/**
 * Data from the market data source that the server cannot use for `symbol`.
 * Asking again gets the same answer. `message` tells the agent why.
 */
export class UnusablePricesError extends Error {
  readonly symbol: string;

  constructor(symbol: string, message: string) {
    super(message);
    this.name = "UnusablePricesError";
    this.symbol = symbol;
  }
}
