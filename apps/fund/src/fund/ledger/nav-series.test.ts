import { describe, expect, it } from "vitest";
import { navSeries } from "./nav-series.ts";
import { TEST_FIXTURES } from "./test-fixtures.ts";

const { fill, bar } = TEST_FIXTURES;

describe("navSeries", () => {
  it("values the lots of each date at that date's prices against the S&P 500", () => {
    const points = navSeries({
      fills: [
        fill({
          symbol: "NVDA",
          side: "buy",
          quantity: 5,
          price: 1000,
          filledOn: "2026-01-06",
        }),
      ],
      spinOffs: [],
      splits: [
        { symbol: "NVDA", date: "2026-01-07", numerator: 10, denominator: 1 },
      ],
      cashEntries: [{ date: "2026-01-05", kind: "deposit", amountUsd: 10_000 }],
      bars: new Map([
        [
          "^GSPC",
          [
            bar("2026-01-05", 5000),
            bar("2026-01-06", 5500),
            bar("2026-01-07", 5500),
          ],
        ],
        // As traded: the price drops tenfold at the split.
        ["NVDA", [bar("2026-01-06", 1000), bar("2026-01-07", 110)]],
      ]),
      startUsd: 10_000,
      from: "2026-01-05",
      to: "2026-01-07",
    });

    expect(points).toEqual([
      { date: "2026-01-05", nav: 10_000, cash: 10_000, benchmark: 10_000 },
      { date: "2026-01-06", nav: 10_000, cash: 5000, benchmark: 11_000 },
      // 50 shares at 110.
      { date: "2026-01-07", nav: 10_500, cash: 5000, benchmark: 11_000 },
    ]);
  });
});
