import { describe, expect, it } from "vitest";
import { UnusablePricesError } from "./unusable-prices-error.ts";
import { noPricesOr } from "./yahoo-market-provider.ts";

/** The error yahoo-finance2 throws when a chart fails its schema check. `result` holds Yahoo's response. */
function failedValidation(result: unknown): Error {
  return Object.assign(new Error("Failed Yahoo Schema validation"), {
    name: "FailedYahooValidationError",
    result,
  });
}

describe("noPricesOr", () => {
  it("treats a chart with no currency and no trading days as no prices, as Yahoo returns for a symbol that now trades under a new one", () => {
    const empty = failedValidation({
      meta: { currency: null, symbol: "OLDCO", regularMarketTime: null },
      indicators: { quote: [{}] },
    });
    expect(noPricesOr("OLDCO", empty)).toBeInstanceOf(UnusablePricesError);
  });

  it("returns any other chart error unchanged", () => {
    const withTradingDays = failedValidation({
      meta: { currency: "USD" },
      timestamp: [1796898600],
      indicators: { quote: [{}] },
    });
    expect(noPricesOr("AAPL", withTradingDays)).toBe(withTradingDays);
  });
});
