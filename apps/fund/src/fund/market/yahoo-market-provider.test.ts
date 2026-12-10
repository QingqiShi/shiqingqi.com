import { describe, expect, it } from "vitest";
import { UnusablePricesError } from "./unusable-prices-error.ts";
import { noPricesOr } from "./yahoo-market-provider.ts";

/** The error yahoo-finance2 throws for a chart that does not match its schema, with Yahoo's answer as `result`. */
function failedValidation(result: unknown): Error {
  return Object.assign(new Error("Failed Yahoo Schema validation"), {
    name: "FailedYahooValidationError",
    result,
  });
}

describe("noPricesOr", () => {
  it("takes a chart with no currency and no trading days, as Yahoo gives for a symbol that trades under a new one, as no prices", () => {
    const empty = failedValidation({
      meta: { currency: null, symbol: "OLDCO", regularMarketTime: null },
      indicators: { quote: [{}] },
    });
    expect(noPricesOr("OLDCO", empty)).toBeInstanceOf(UnusablePricesError);
  });

  it("keeps any other failed chart as the failure it is", () => {
    const withTradingDays = failedValidation({
      meta: { currency: "USD" },
      timestamp: [1796898600],
      indicators: { quote: [{}] },
    });
    expect(noPricesOr("AAPL", withTradingDays)).toBe(withTradingDays);
  });
});
