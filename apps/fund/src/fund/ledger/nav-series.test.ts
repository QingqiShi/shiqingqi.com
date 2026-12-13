import { describe, expect, it } from "vitest";
import { navSeries, type NavSeriesInput } from "./nav-series.ts";
import { TEST_FIXTURES } from "./test-fixtures.ts";

const { fill, bar } = TEST_FIXTURES;

const INDEX = new Map([
  [
    "^GSPC",
    [bar("2026-01-05", 5000), bar("2026-01-06", 5500), bar("2026-01-07", 5500)],
  ],
]);

const DEPOSITS: NavSeriesInput["deposits"] = [
  // Bought at 4000 before the open; 5000 more at 5000 two days later.
  {
    date: "2026-01-05",
    kind: "deposit",
    amountUsd: 10_000,
    benchmarkShares: 2.5,
  },
  {
    date: "2026-01-07",
    kind: "deposit",
    amountUsd: 5000,
    benchmarkShares: 1,
  },
];

const UNPRICED: NavSeriesInput["deposits"] = [
  {
    date: "2026-01-05",
    kind: "deposit",
    amountUsd: 10_000,
    benchmarkShares: 2,
  },
  {
    date: "2026-01-06",
    kind: "deposit",
    amountUsd: 5000,
    benchmarkShares: null,
  },
];

describe("navSeries", () => {
  it("values the lots of each date at that date's prices, and the benchmark at the shares each deposit bought times each close", () => {
    const points = navSeries({
      cashEntries: DEPOSITS,
      deposits: DEPOSITS,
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
      bars: new Map([
        ...INDEX,
        // As traded: the price drops tenfold at the split.
        ["NVDA", [bar("2026-01-06", 1000), bar("2026-01-07", 110)]],
      ]),
      from: "2026-01-05",
      to: "2026-01-07",
    });

    expect(points).toEqual([
      {
        date: "2026-01-05",
        nav: 10_000,
        cash: 10_000,
        invested: 10_000,
        benchmark: 12_500,
      },
      {
        date: "2026-01-06",
        nav: 10_000,
        cash: 5000,
        invested: 10_000,
        benchmark: 13_750,
      },
      // 50 shares at 110; 3.5 shares of the index at 5500.
      {
        date: "2026-01-07",
        nav: 15_500,
        cash: 10_000,
        invested: 15_000,
        benchmark: 19_250,
      },
    ]);
  });

  it("has no benchmark value from the date of a deposit that has no benchmark shares recorded", () => {
    const points = navSeries({
      fills: [],
      spinOffs: [],
      splits: [],
      cashEntries: UNPRICED,
      deposits: UNPRICED,
      bars: INDEX,
      from: "2026-01-05",
      to: "2026-01-07",
    });

    expect(points.map((point) => point.benchmark)).toEqual([
      10_000,
      null,
      null,
    ]);
  });
});
