import { describe, expect, it } from "vitest";
import { derivePortfolio } from "./derive-portfolio.ts";
import { TEST_FIXTURES } from "./test-fixtures.ts";
import { waitingDividends } from "./waiting-dividends.ts";

const { fill } = TEST_FIXTURES;

const fills = [
  fill({
    symbol: "NVDA",
    side: "buy",
    quantity: 3,
    price: 1200,
    filledOn: "2026-06-01",
  }),
  // Bought on the ex-date: too late for the dividend.
  fill({
    symbol: "NVDA",
    side: "buy",
    quantity: 5,
    price: 120,
    filledOn: "2026-06-11",
  }),
  fill({
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    price: 200,
    filledOn: "2026-06-12",
  }),
];
const splits = [
  { symbol: "NVDA", date: "2026-06-10", numerator: 10, denominator: 1 },
];
const dividends = [
  { symbol: "NVDA", exDate: "2026-06-11", amount: 0.5 },
  { symbol: "AAPL", exDate: "2026-06-12", amount: 0.25 },
  { symbol: "NVDA", exDate: "2026-09-11", amount: 0.5 },
];

describe("waitingDividends", () => {
  it("asks for the dividend on shares held at the open of the ex-date, at 85% after the withholding tax, until the owner records it", () => {
    const waiting = (recorded: string[]) =>
      waitingDividends({
        fills,
        splits,
        spinOffs: [],
        dividends,
        recordedKeys: new Set(recorded),
        asOf: "2026-06-15",
      });

    // 3 shares became 30 at the split; the 5 bought on the ex-date do not count.
    expect(waiting([])).toEqual([
      {
        symbol: "NVDA",
        exDate: "2026-06-11",
        shares: 30,
        perShare: 0.5,
        gross: 15,
        tax: 2.25,
        net: 12.75,
      },
    ]);
    expect(waiting(["dividend:NVDA:2026-06-11"])).toEqual([]);
  });
});

describe("a recorded dividend in the book", () => {
  it("adds the net to cash and profit, and keeps the tax withheld", () => {
    const portfolio = derivePortfolio({
      fills: [],
      splits: [],
      spinOffs: [],
      cashEntries: [
        { date: "2026-06-01", kind: "deposit", amountUsd: 1000 },
        {
          date: "2026-06-20",
          kind: "dividend",
          amountUsd: 12.75,
          taxWithheldUsd: 2.25,
        },
      ],
      asOf: "2026-06-30",
    });
    expect(portfolio).toMatchObject({
      cash: 1012.75,
      dividends: 12.75,
      dividendTaxWithheld: 2.25,
    });
  });
});
